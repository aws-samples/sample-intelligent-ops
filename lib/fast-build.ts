import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as snsSubscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import * as aiops from 'aws-cdk-lib/aws-aiops';
import { Construct } from 'constructs';

export interface FastBuildStackProps extends cdk.StackProps {

}

export class FastBuildStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: FastBuildStackProps) {
    super(scope, id, props);

    // Create SNS topic for CloudWatch Investigation to send messages
    const cwIntegrationTopic = new sns.Topic(this, 'CwIntegrationTopic', {
      topicName: 'cwIntegrationTopic'
    });

    // Allow CloudWatch to publish to the SNS topic
    cwIntegrationTopic.addToResourcePolicy(new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      principals: [
        new iam.ServicePrincipal('cloudwatch.amazonaws.com'),
        new iam.ServicePrincipal('aiops.amazonaws.com')
      ],
      actions: ['sns:Publish'],
      resources: [cwIntegrationTopic.topicArn]
    }));

    // Create S3 bucket to store SNS sent investigation messages
    const messagesBucket = new s3.Bucket(this, 'SnsMessagesBucket', {
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: false
    });

    // Create Lambda function to enrich and save SNS messages to S3
    const parseMessageFunction = new lambda.Function(this, 'ParseMessageFunction', {
      runtime: lambda.Runtime.NODEJS_20_X,
      handler: 'index.handler',
      code: lambda.Code.fromInline(`
const { S3Client, PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const s3 = new S3Client();

exports.handler = async (event) => {
  console.log('Incoming event:', JSON.stringify(event, null, 2));

  for (const record of event.Records) {
    const snsMessage = record.Sns;
    const messageBody = JSON.parse(snsMessage.Message);

    // Extract key elements based on message type
    let extractedKeys = {
      sortKey: messageBody.creationTime,
      investigationGroupId: messageBody.investigationGroupId || 'unknown',
      investigationId: messageBody.investigationId || 'unknown',
      investigationName: messageBody.name || messageBody.investigationName || 'unknown',
      type: messageBody.type,
      source: messageBody.source || 'unknown'
    };

    if (messageBody.type === 'InvestigationEvent') {
      console.log('Processing InvestigationEvent type message');
      extractedKeys = extractInvestigationEventKeys(messageBody);

      try {
        // Try to load from S3 bucket using investigation group ID as prefix and investigation name as filename
        const objectKey = \`\${extractedKeys.investigationGroupId}/\${extractedKeys.investigationName}.json\`;
        console.log(\`Attempting to load existing data from S3: \${objectKey}\`);

        let seriesData;
        try {
          // Try to get the object from S3
          const getObjectResponse = await s3.send(new GetObjectCommand({
            Bucket: process.env.BUCKET_NAME,
            Key: objectKey
          }));

          // Get the response body as text directly using the built-in transformToString method
          const bodyContents = await getObjectResponse.Body.transformToString();
          const existingData = JSON.parse(bodyContents);

          console.log('Found existing series data in S3');
          seriesData = existingData.series;
          // <placeholder>

        } catch (error) {
          // If the object doesn't exist or there's another error, create a new array
          console.log('Error loading from S3 or file does not exist, creating new array:', error);
          seriesData = [];
        }

        // Add the extracted keys to the series array
        seriesData.push(extractedKeys);

        // Resort the series array by sortKey
        seriesData.sort((a, b) => b.sortKey - a.sortKey); // Sort in descending order (newest first)

        // Create the object with the series array
        const seriesObject = { series: seriesData };

        // Save the updated object back to S3
        await s3.send(new PutObjectCommand({
          Bucket: process.env.BUCKET_NAME,
          Key: objectKey,
          Body: JSON.stringify(seriesObject, null, 2),
          ContentType: 'application/json'
        }));

        console.log('Successfully updated series data in S3');
      } catch (error) {
        console.error('Error processing investigation event:', error);
      }
    } else if (messageBody.type === 'Investigation') {
      console.log('Skipping Investigation type message');
      // extractedKeys = extractInvestigationKeys(messageBody);
    } else {
      console.log(\`Unknown message type: \${messageBody.type}\`);
    }
  }
};

/**
 * Extract key elements from InvestigationEvent type messages
 * @param {Object} message - The parsed message body
 * @returns {Object} Extracted key elements
 */
function extractInvestigationEventKeys(message) {
  const keys = {
    sortKey: message.creationTime,
    investigationGroupId: message.investigationGroupId,
    investigationId: message.investigationId,
    investigationName: message.investigationName,
    eventTypeDetails: message.eventTypeDetails,
    investigationCreationTime: new Date(message.investigationCreationTime).toISOString(),
    lastModificationTime: new Date(message.lastModificationTime).toISOString(),
  };

  // Add optional fields if they exist
  if (message.eventFilter) keys.eventFilter = message.eventFilter;
  if (message.eventSummary) keys.eventSummary = message.eventSummary;
  if (message.eventTypeDetails) keys.eventTypeDetails = message.eventTypeDetails;
  if (message.investigationWindow) {
    // Convert epoch time to ISO string format
    keys.investigationWindow = {
      startTime: new Date(message.investigationWindow.startTime).toISOString(),
      endTime: new Date(message.investigationWindow.endTime).toISOString()
    };
  }

  return keys;
}

/**
 * Extract key elements from Investigation type messages
 * @param {Object} message - The parsed message body
 * @returns {Object} Extracted key elements
 */
function extractInvestigationKeys(message) {
  const keys = {
    sortKey: message.creationTime,
    investigationGroupId: message.investigationGroupId,
    investigationId: message.investigationId,
    investigationName: message.name, // Note: Investigation uses 'name' instead of 'investigationName'
    previousStatus: message.previousStatus,
    status: message.status,
    creationTime: new Date(message.creationTime).toISOString(),
    lastModificationTime: new Date(message.lastModificationTime).toISOString()
  };

  // Add window details if they exist
  if (message.window) {
    keys.window = {
      startTime: new Date(message.window.startTime).toISOString(),
      endTime: new Date(message.window.endTime).toISOString()
    };
  }

  return keys;
}`),
      environment: {
        BUCKET_NAME: messagesBucket.bucketName
      }
    });
    new logs.LogGroup(this, 'ParseMessageFunctionGroup', {
      logGroupName: `/aws/lambda/${parseMessageFunction.functionName}`,
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });
    // Grant Lambda permission to read and write to S3
    messagesBucket.grantReadWrite(parseMessageFunction);

    // Subscribe Lambda to SNS topic
    cwIntegrationTopic.addSubscription(new snsSubscriptions.LambdaSubscription(parseMessageFunction));

    // // Create IAM role for AIOps Investigation Group
    // const aiOpsRole = new iam.Role(this, 'MyAiOpsRole', {
    //   assumedBy: new iam.ServicePrincipal('aiops.amazonaws.com'),
    //   managedPolicies: [
    //     iam.ManagedPolicy.fromAwsManagedPolicyName('AIOpsAssistantPolicy')
    //   ]
    // });

    // // Create CloudWatch Investigation Group
    // const investigationGroup = new aiops.CfnInvestigationGroup(this, 'InvestigationGroup', {
    //   name: 'intelligent-ops-investigation-group',
    //   roleArn: aiOpsRole.roleArn,
    //   chatbotNotificationChannels: [{
    //     snsTopicArn: cwIntegrationTopic.topicArn
    //   }]
    // });

    // Create Lambda function to for testing workloads
    const lambdaFunction = new lambda.Function(this, 'MyTestFunction', {
      runtime: lambda.Runtime.PYTHON_3_11,
      handler: 'index.handler',
      code: lambda.Code.fromInline(`
import json
import time

def handler(event, context):
    print(json.dumps(event, indent=2))
    time.sleep(10)
    return {'statusCode': 200, 'body': 'OK'}
      `),
      timeout: cdk.Duration.seconds(20),
      memorySize: 128,
      tracing: lambda.Tracing.ACTIVE,
      reservedConcurrentExecutions: 1
    });
    
    // Outputs
    new cdk.CfnOutput(this, 'MessagesBucketName', {
      value: messagesBucket.bucketName,
      description: 'S3 bucket name for storing investigation messages'
    });
    
    new logs.LogGroup(this, 'MyTestFunctionLogGroup', {
      logGroupName: `/aws/lambda/${lambdaFunction.functionName}`,
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // Create SSM runbook to increase Lambda concurrency in the test workload
    const concurrencyUpdateRunbook = new ssm.CfnDocument(this, 'LambdaConcurrencyUpdateRunbook', {
      documentType: 'Automation',
      name: 'UpdateLambdaConcurrency',
      content: {
        schemaVersion: '0.3',
        description: 'Updates the reserved concurrency for the mytestfunction Lambda function',
        parameters: {
          ConcurrencyLimit: {
            type: 'Integer',
            description: 'The new concurrency limit to set',
            default: 5
          },
          FunctionName: {
            type: 'String',
            description: 'The name of the Lambda function',
            default: lambdaFunction.functionName
          }
        },
        mainSteps: [
          {
            name: 'updateConcurrency',
            action: 'aws:executeAwsApi',
            inputs: {
              Service: 'Lambda',
              Api: 'PutFunctionConcurrency',
              FunctionName: '{{ FunctionName }}',
              ReservedConcurrentExecutions: '{{ ConcurrencyLimit }}'
            }
          }
        ]
      }
    });

    // Create IAM role for the runbook
    const runbookRole = new iam.Role(this, 'LambdaConcurrencyRunbookRole', {
      assumedBy: new iam.ServicePrincipal('ssm.amazonaws.com'),
      description: 'Role for SSM runbook to update Lambda concurrency'
    });

    // Add permissions to update Lambda concurrency
    runbookRole.addToPolicy(new iam.PolicyStatement({
      actions: ['lambda:PutFunctionConcurrency'],
      resources: [lambdaFunction.functionArn],
      effect: iam.Effect.ALLOW
    }));

    // Export the runbook name for reference
    new cdk.CfnOutput(this, 'ConcurrencyRunbookName', {
      value: concurrencyUpdateRunbook.name || 'UpdateLambdaConcurrency',
      description: 'SSM Runbook name for updating Lambda concurrency'
    });

    const api = new apigateway.RestApi(this, 'MyTestApi', {
      deploy: false
    });

    api.root.addMethod('GET', new apigateway.LambdaIntegration(lambdaFunction));

    const deployment = new apigateway.Deployment(this, 'Deployment', {
      api
    });

    const apiLogGroup = new logs.LogGroup(this, 'ApiGatewayLogGroup', {
      logGroupName: `API-Gateway-Execution-Logs_${api.restApiId}/prod`,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      retention: logs.RetentionDays.ONE_WEEK
  });
    const stage = new apigateway.Stage(this, 'Stage', {
      deployment,
      stageName: 'prod',
      tracingEnabled: true,
      accessLogDestination: new apigateway.LogGroupLogDestination(apiLogGroup),
      accessLogFormat: apigateway.AccessLogFormat.jsonWithStandardFields()
    });

    new cdk.CfnOutput(this, 'ApiUrl', {
      value: `https://${api.restApiId}.execute-api.${this.region}.amazonaws.com/prod`,
      description: 'API Gateway URL'
    });

    // Create alarm that is to be used to trigger CloudWatch Investigation
    new cloudwatch.Alarm(this, '5XXErrorAlarm', {
      alarmName: 'API-Gateway-5XX-Errors',
      metric: new cloudwatch.MathExpression({
        expression: '(m1/m2)*100',
        period: cdk.Duration.minutes(1),
        usingMetrics: {
          m1: new cloudwatch.Metric({
            namespace: 'AWS/ApiGateway',
            metricName: '5XXError',
            dimensionsMap: {
              ApiName: api.restApiName,
              Stage: 'prod'
            },
            statistic: 'Sum',
            period: cdk.Duration.minutes(1)
          }),
          m2: new cloudwatch.Metric({
            namespace: 'AWS/ApiGateway',
            metricName: 'Count',
            dimensionsMap: {
              ApiName: api.restApiName,
              Stage: 'prod'
            },
            statistic: 'Sum',
            period: cdk.Duration.minutes(1)
          })
        }
      }),
      threshold: 10,
      evaluationPeriods: 1,
      datapointsToAlarm: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });
  }
}
