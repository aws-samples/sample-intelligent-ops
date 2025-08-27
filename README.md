## Architecture Diagram
![Architecture Diagram](media/architecture-diagram.png)

## Prerequisites
- An AWS Account with Bedrock access
- AWS CLI (v2.27.63 or higher) configured with appropriate credentials
- Slack or Microsoft Teams access with permissions to integrate with AWS Chatbot
- Web browser with WebAudio API support
- Node.js (v18 or higher)
- Python 3.11 or higher (for test traffic generation)

## Deploy Test Workload
Deploy the CloudFormation template to create a test infrastructure:

```bash
aws cloudformation deploy \
  --template-file cf-template.yml \
  --stack-name intelligent-operations-test-stack \
  --capabilities CAPABILITY_IAM \
  --region us-east-1
# aws cloudformation deploy --template-file cf-template.yml --stack-name intelligent-operations-test-stack --capabilities CAPABILITY_IAM --region us-east-1 --profile sandpit
```
## Setting Up Amazon CloudWatch Investigation
1. Set up Amazon Q Developer in chat applications (AWS Chatbot) to use SNS topic integration for investigation findings forwarding
    a. In AWS Console, go to Amazon Q Developer in chat applications (previously AWS Chatbot) console
    b. If you already have a chat client configured and want to reuse it, skip to step e
    c. Create a new client by clicking the 'Configure new client' button
    d. Select the type of client and hit configure, follow through the wizard to complete the configuration
    e. Go to the client setting in AWS Chatbot console and edit the "Notifications" section so that it includes the "cwintegrationTopic" SNS topic

2. Configure CloudWatch Q investigation
    a. In CloudWatch console, go to 'Configuration' under AI Operations, make sure you are in 'us-east-1' region
    b. Click 'Configure for this account' button if you don't have one already configured
    c. Leave default setting is click "Create investigation group" button, this will complete the configuration with the basic settings.
    d. Click into 'Configuration' again and finish the optional configuration by adding the Chat integration SNS topic to the configuration
    e. Go to 'All alarms' in CloudWatch console, edit the 'API-Gateway-5XX-Errors' alarm to add an 'Investigation' action pointing to the default investigation group created in step c.

3. Trigger CloudWatch Investigations using test workload
    a. Open 'request_generator.py' file in 'test' directory, update line 8 with the test workload API URL, the URL can be found in CloudFormation console from the 'intelligent-operations-test-stack' Outputs section.
    b. Make sure 'asyncio' and 'aiohttp' packages are installed in your local Python environment
    c. Run 'request_generator.py', this will generate 10 concurrent requests to the API Gateway endpoint to simulate high error rates and trigger the CloudWatch investigation flow.
      ```bash
      python3 test/request_generator.py
      ```
    d. Wait for a few minutes, you should see the CloudWatch alarm triggered and in CloudWatch AiOps investigation, you should see an new investigation has just started

## Running the Voice Streaming Server
1. Find and take note of your CloudWatch Investigation group ID
```bash
aws aiops list-investigation-groups --region us-east-1
# the investigation group id is the last segment of the output ARN, e.g. arn:aws:aiops:us-east-1:123456789012:investigation-group/ThisPartIsTheId
````
2. Update the `.env.example` file with your specific resource IDs and save the file as `.env`:
   - `Q_INVESTIGATION_BUCKET`: Your S3 bucket name found in CloudFormation console from the 'intelligent-operations-test-stack' Outputs section
   - `INVESTIGATION_GROUP_ID`: the investigation group ID noted from previous step

3. Install dependencies:
   ```bash
   npm install
   ```

4. Build the TypeScript code:
   ```bash
   npm run build
   ```

5. Start the development server:
   ```bash
   npm run start
   ```
   
## Testing the System

1. Access the application at `http://localhost:5173`, make sure you allow microphone access

2. Follow the example questions in /test/questions.txt to go through the test interaction with the voice-enabled assistant

3. Verify Lambda function concurrency has been increased to 5 from the AWS Console, the name of the test function is something like 'intelligent-operations-test-MyTestFunctionXXXXXXX'

## Usage Workflow
![Usage Workflow](media/usage_flow.png)

## Delete the Test Stack

Delete the CloudFormation stack to clean up all resources:

```bash
aws cloudformation delete-stack \
  --stack-name intelligent-operations-test-stack \
  --region us-east-1
```
