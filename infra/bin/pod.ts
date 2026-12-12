import { App } from "aws-cdk-lib";
import { PodStack } from "../lib/pod-stack.ts";
new PodStack(new App(), "PodStack", { env: { region: "us-east-1", account: process.env.CDK_DEFAULT_ACCOUNT } });
