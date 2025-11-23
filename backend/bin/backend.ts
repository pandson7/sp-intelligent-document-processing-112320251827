#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { IdpStack112320251827 } from '../lib/backend-stack';

const app = new cdk.App();
new IdpStack112320251827(app, 'IdpStack112320251827', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION,
  },
});
