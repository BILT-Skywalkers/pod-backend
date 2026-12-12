import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import {
  CreateScheduleCommand,
  DeleteScheduleCommand,
  ResourceNotFoundException,
  SchedulerClient,
} from "@aws-sdk/client-scheduler";
import { SFNClient, StartExecutionCommand } from "@aws-sdk/client-sfn";
import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import type { CloseInput, Files, PodCloser, Queue } from "./index.ts";

export interface AwsOptions {
  region: string;
  credentials?: { accessKeyId: string; secretAccessKey: string };
}
export const SCHEDULE_GROUP = "pod";

export class AwsCloser implements PodCloser {
  private scheduler: SchedulerClient;
  private sfn: SFNClient;
  private machine: string;
  private role: string;
  constructor(o: AwsOptions, machine: string, role: string) {
    this.scheduler = new SchedulerClient(o);
    this.sfn = new SFNClient(o);
    this.machine = machine;
    this.role = role;
  }
  async schedule({ building_hash, pod_id }: CloseInput, at: Date) {
    const name = { Name: pod_id, GroupName: SCHEDULE_GROUP };
    await this.scheduler.send(new DeleteScheduleCommand(name)).catch((e) => {
      if (!(e instanceof ResourceNotFoundException)) throw e;
    });
    // Schedules work in whole seconds and must be in the future.
    const when = new Date(Math.max(at.getTime() + 1_000, Date.now() + 60_000));
    await this.scheduler.send(
      new CreateScheduleCommand({
        ...name,
        ScheduleExpression: `at(${when.toISOString().slice(0, 19)})`,
        FlexibleTimeWindow: { Mode: "OFF" },
        ActionAfterCompletion: "DELETE",
        Target: {
          Arn: this.machine,
          RoleArn: this.role,
          Input: JSON.stringify({ building_hash, pod_id, force: false, drill: "none" }),
        },
      }),
    );
  }
  async closeNow({ building_hash, pod_id, force = false, drill }: CloseInput) {
    await this.sfn.send(
      new StartExecutionCommand({
        stateMachineArn: this.machine,
        input: JSON.stringify({ building_hash, pod_id, force, drill: drill ?? "none" }),
      }),
    );
  }
}

export class SqsQueue implements Queue {
  private sqs: SQSClient;
  private url: string;
  constructor(o: AwsOptions, url: string) {
    this.sqs = new SQSClient(o);
    this.url = url;
  }
  async send(job: Record<string, string>) {
    await this.sqs.send(new SendMessageCommand({ QueueUrl: this.url, MessageBody: JSON.stringify(job) }));
  }
}

export class S3Files implements Files {
  private s3: S3Client;
  private bucket: string;
  constructor(o: AwsOptions, bucket: string) {
    this.s3 = new S3Client(o);
    this.bucket = bucket;
  }
  async putJson(key: string, value: unknown) {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: JSON.stringify(value, null, 2),
        ContentType: "application/json",
      }),
    );
  }
}
