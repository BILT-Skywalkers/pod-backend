import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import { AttributeType, BillingMode, ProjectionType, Table } from "aws-cdk-lib/aws-dynamodb";
import { PolicyStatement, Role, ServicePrincipal, User } from "aws-cdk-lib/aws-iam";
import { Code, Function as Lambda, Runtime } from "aws-cdk-lib/aws-lambda";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import { BlockPublicAccess, Bucket, BucketEncryption } from "aws-cdk-lib/aws-s3";
import { SqsEventSource } from "aws-cdk-lib/aws-lambda-event-sources";
import { Queue, QueueEncryption } from "aws-cdk-lib/aws-sqs";
import { CfnScheduleGroup } from "aws-cdk-lib/aws-scheduler";
import { Secret } from "aws-cdk-lib/aws-secretsmanager";
import {
  Choice,
  Condition,
  DefinitionBody,
  Fail,
  JsonPath,
  StateMachine,
  Succeed,
  TaskInput,
  Wait,
  WaitTime,
  type State,
} from "aws-cdk-lib/aws-stepfunctions";
import { LambdaInvoke } from "aws-cdk-lib/aws-stepfunctions-tasks";
import type { Construct } from "constructs";
import { buildSync } from "esbuild";
import { cpSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "../..");
/** Bundles one worker into a folder Lambda can run. */
function bundle(entry: string) {
  const outdir = join(ROOT, "infra/cdk.out/bundles", entry);
  buildSync({
    entryPoints: [join(ROOT, "workers", `${entry}.ts`)],
    outfile: join(outdir, "index.mjs"),
    bundle: true,
    minify: true,
    platform: "node",
    format: "esm",
    target: "node24",
    external: ["playwright-core"],
    // Some dependencies still call require().
    banner: { js: 'import{createRequire}from"node:module";const require=createRequire(import.meta.url);' },
  });
  // Playwright loads its own files at run time, so it ships whole instead of bundled.
  if (readFileSync(join(outdir, "index.mjs"), "utf8").includes("playwright-core"))
    cpSync(join(ROOT, "node_modules/playwright-core"), join(outdir, "node_modules/playwright-core"), {
      recursive: true,
    });
  return Code.fromAsset(outdir);
}

export class PodStack extends Stack {
  constructor(scope: Construct, id: string, props: StackProps) {
    super(scope, id, props);
    const table = new Table(this, "AppTable", {
      tableName: "pod-app",
      partitionKey: { name: "PK", type: AttributeType.STRING },
      sortKey: { name: "SK", type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "ttl",
      removalPolicy: RemovalPolicy.DESTROY, // hackathon data only
    });
    table.addGlobalSecondaryIndex({
      indexName: "GSI1",
      partitionKey: { name: "gsi_status", type: AttributeType.STRING },
      sortKey: { name: "gsi_closes", type: AttributeType.STRING },
      projectionType: ProjectionType.KEYS_ONLY,
    });
    const bucket = new Bucket(this, "Raw", {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      lifecycleRules: [{ expiration: Duration.days(30) }],
      removalPolicy: RemovalPolicy.RETAIN,
    });
    // Values are set by hand after the first deploy (see docs/ARCHITECTURE.md), so no key is ever in a template.
    const whopKey = new Secret(this, "WhopKey", { secretName: "pod/whop-api-key" });

    const mailKey = new Secret(this, "MailKey", { secretName: "pod/resend-api-key" });
    // The mail account order emails are sent from, and its app password.
    const smtpUser = new Secret(this, "SmtpUser", { secretName: "pod/smtp-user" });
    const smtpPass = new Secret(this, "SmtpPass", { secretName: "pod/smtp-pass" });

    const common = {
      DATA_MODE: "live",
      DDB_TABLE: table.tableName,
      POD_AWS_REGION: this.region,
      S3_BUCKET: bucket.bucketName,
      DEMO_CLOCK: "on",
    };
    const worker = (id: string, entry: string, seconds: number, env: Record<string, string>) => {
      const fn = new Lambda(this, id, {
        runtime: Runtime.NODEJS_24_X,
        handler: "index.handler",
        code: bundle(entry),
        memorySize: 512,
        timeout: Duration.seconds(seconds),
        environment: { ...common, ...env },
        logGroup: new LogGroup(this, `${id}Logs`, {
          retention: RetentionDays.ONE_MONTH,
          removalPolicy: RemovalPolicy.DESTROY,
        }),
      });
      table.grantReadWriteData(fn);
      return fn;
    };

    // PodLifecycle: the only thing that captures, voids or refunds.
    const lifecycle = worker("LifecycleWorker", "lifecycle-handler", 120, {
      WHOP_MODE: "live",
      WHOP_ENV: "sandbox",
      WHOP_COMPANY_ID: "biz_XINLPAD9kY8lny",
      // Until the mail account's secrets are set, sending fails and is logged. The order itself isn't affected.
      EMAIL_MODE: "live",
      EMAIL_PROVIDER: "smtp",
      ...(process.env.EMAIL_FROM && { EMAIL_FROM: process.env.EMAIL_FROM }),
      SECRETS: JSON.stringify({
        WHOP_API_KEY: whopKey.secretName,
        RESEND_API_KEY: mailKey.secretName,
        SMTP_USER: smtpUser.secretName,
        SMTP_PASS: smtpPass.secretName,
      }),
    });
    whopKey.grantRead(lifecycle);
    mailKey.grantRead(lifecycle);
    smtpUser.grantRead(lifecycle);
    smtpPass.grantRead(lifecycle);
    bucket.grantPut(lifecycle, "packing/*");
    const machine = this.lifecycleMachine(lifecycle);

    // Prompt bar: Claude plans the list. This worker has no payment key and no way to start the lifecycle.
    const claudeKey = new Secret(this, "ClaudeKey", { secretName: "pod/anthropic-api-key" });
    const queue = (id: string, visible: Duration) =>
      new Queue(this, id, {
        encryption: QueueEncryption.SQS_MANAGED,
        enforceSSL: true,
        visibilityTimeout: visible,
        retentionPeriod: Duration.hours(1), // nobody is waiting for an old answer
        deadLetterQueue: {
          maxReceiveCount: 2,
          queue: new Queue(this, `${id}Dead`, { encryption: QueueEncryption.SQS_MANAGED, enforceSSL: true }),
        },
      });
    const prompts = queue("PromptJobs", Duration.minutes(12));
    const stringKey = new Secret(this, "StringKey", { secretName: "pod/string-api-key" });
    const prompter = worker("PromptWorker", "prompt-handler", 120, {
      LLM_MODE: "live",
      SECRETS: JSON.stringify({ ANTHROPIC_API_KEY: claudeKey.secretName, STRING_API_KEY: stringKey.secretName }),
    });
    claudeKey.grantRead(prompter);
    stringKey.grantRead(prompter);
    bucket.grantPut(prompter, "pages/*");
    prompter.addEventSource(new SqsEventSource(prompts, { batchSize: 1 }));

    // Brand visits: drive a String browser. Two at a time, so one shop never sees a crowd from us.
    const scrapes = queue("ScrapeJobs", Duration.minutes(18));
    const scraper = worker("ScrapeWorker", "scrape-handler", 180, {
      LLM_MODE: "live",
      SECRETS: JSON.stringify({ ANTHROPIC_API_KEY: claudeKey.secretName, STRING_API_KEY: stringKey.secretName }),
    });
    claudeKey.grantRead(scraper);
    stringKey.grantRead(scraper);
    bucket.grantPut(scraper, "pages/*");
    scraper.addEventSource(new SqsEventSource(scrapes, { batchSize: 1, maxConcurrency: 2 }));

    const group = new CfnScheduleGroup(this, "Schedules", { name: "pod" });
    const schedulerRole = new Role(this, "SchedulerRole", {
      assumedBy: new ServicePrincipal("scheduler.amazonaws.com"),
    });
    machine.grantStartExecution(schedulerRole);

    // Netlify Server's identity.
    const netlify = new User(this, "NetlifyServer", { userName: "pod-netlify-server" });
    netlify.addToPolicy(
      new PolicyStatement({
        actions: [
          "dynamodb:GetItem",
          "dynamodb:Query",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
          "dynamodb:DeleteItem",
          "dynamodb:BatchWriteItem",
          "dynamodb:ConditionCheckItem",
        ],
        resources: [table.tableArn, `${table.tableArn}/index/*`],
      }),
    );
    machine.grantStartExecution(netlify);
    prompts.grantSendMessages(netlify);
    scrapes.grantSendMessages(netlify);
    new CfnOutput(this, "ScrapeQueueUrl", { value: scrapes.queueUrl });
    new CfnOutput(this, "PromptQueueUrl", { value: prompts.queueUrl });
    netlify.addToPolicy(
      new PolicyStatement({
        actions: ["scheduler:CreateSchedule", "scheduler:DeleteSchedule"],
        resources: [this.formatArn({ service: "scheduler", resource: "schedule", resourceName: `${group.name}/*` })],
      }),
    );
    netlify.addToPolicy(
      new PolicyStatement({
        actions: ["iam:PassRole"],
        resources: [schedulerRole.roleArn],
        conditions: { StringEquals: { "iam:PassedToService": "scheduler.amazonaws.com" } },
      }),
    );
    new CfnOutput(this, "StateMachineArn", { value: machine.stateMachineArn });
    new CfnOutput(this, "SchedulerRoleArn", { value: schedulerRole.roleArn });
    new CfnOutput(this, "TableName", { value: table.tableName });
    new CfnOutput(this, "BucketName", { value: bucket.bucketName });
    new CfnOutput(this, "NetlifyUserName", { value: netlify.userName });
  }

  /** Same path as runLifecycle() in workers/lifecycle.ts: each step names the next one. */
  private lifecycleMachine(fn: Lambda) {
    const task = (step: string, retries: number) =>
      new LambdaInvoke(this, `Step ${step}`, {
        stateName: step,
        lambdaFunction: fn,
        payload: TaskInput.fromObject({
          step,
          "building_hash.$": "$.building_hash",
          "pod_id.$": "$.pod_id",
          "force.$": "$.force",
          "drill.$": "$.drill",
          run_id: JsonPath.executionName,
          started_at: JsonPath.executionStartTime,
        }),
        resultSelector: { "next.$": "$.Payload" },
        resultPath: "$.result",
        retryOnServiceExceptions: false,
      }).addRetry({
        maxAttempts: retries,
        interval: Duration.seconds(5),
        backoffRate: 2,
        maxDelay: Duration.minutes(5),
      });
    const t = {
      lock: task("lock", 8),
      charge: task("charge", 6),
      order: task("order", 4),
      confirm: task("confirm", 8),
      unwind: task("unwind", 12),
      release: task("release", 8),
    };
    const done = new Succeed(this, "Done", { stateName: "done" });
    const person = new Fail(this, "NeedsAPerson", {
      stateName: "needs a person",
      cause: "The order's outcome is unknown or money couldn't be returned. Check the pod's shares and order.",
    });
    const after = (name: keyof typeof t, wait: Duration | null, to: (keyof typeof t)[]) => {
      const c = new Choice(this, `After ${name}`, { stateName: `after ${name}` });
      const when = (next: string, state: State) => c.when(Condition.stringEquals("$.result.next", next), state);
      for (const n of to) when(n, t[n]);
      if (wait) {
        const w = new Wait(this, `Wait ${name}`, { stateName: `wait to ${name}`, time: WaitTime.duration(wait) });
        w.next(t[name]);
        when("wait", w);
      }
      c.otherwise(done); // "skip" or "done"
      t[name].next(c);
    };
    after("lock", Duration.seconds(15), ["charge", "unwind"]);
    after("charge", null, ["order", "unwind"]);
    after("order", Duration.seconds(15), ["confirm", "unwind"]);
    after("confirm", null, ["release"]);
    after("unwind", null, ["release"]);
    after("release", Duration.minutes(2), []);
    const caught = { resultPath: "$.error" };
    t.lock.addCatch(t.unwind, caught);
    t.charge.addCatch(t.unwind, caught);
    for (const x of [t.order, t.confirm, t.unwind, t.release]) x.addCatch(person, caught);
    return new StateMachine(this, "PodLifecycle", {
      stateMachineName: "PodLifecycle",
      definitionBody: DefinitionBody.fromChainable(t.lock),
      timeout: Duration.hours(12),
    });
  }
}
