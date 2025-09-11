## Architecture Diagram
![Architecture Diagram](media/architecture-diagram.png)

## Prerequisites
- An AWS Account with Amazon Bedrock and Amazon Q Developer in Chat Applications (AWS Chatbot) access. If you don't have an AWS account, see [How do I create and activate a new Amazon Web Services account?](https://aws.amazon.com/premiumsupport/knowledge-center/create-and-activate-aws-account/).
- Access to 'us-east-1' region in your AWS account – a region that Amazon Nova Sonic in Amazon Bedrock is available. Check out the [latest model support by AWS Region in Amazon Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/models-regions.html).
- AWS CLI (v2.27.63 or higher) configured with appropriate credentials. See [Installing or updating to the latest version of the AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) if you don't have it.
- Slack or Microsoft Teams access with permissions to integrate with AWS Chatbot
- Web browser with WebAudio API support
- Node.js (v18 or higher). [Download Node.js](https://nodejs.org/) and install if you don't have it.
- Python 3.11 or higher with 'aiohttp' package (for test traffic generation). [Download Python](https://www.python.org/downloads/) and install if you don't have it.

## Deploy the Solution
1. Clone the solution repository on GitHub
   ```bash
   git clone https://github.com/aws-samples/sample-intelligent-ops
   ```

2. Deploy the AWS CloudFormation template to create the test infrastructure
   ```bash
   aws cloudformation deploy \
   --template-file cf-template.yml \
   --stack-name intelligent-operations-test-stack \
   --capabilities CAPABILITY_IAM \
   --region us-east-1
   ```

## Set up Amazon Q Developer in Chat Applications (AWS Chatbot)
In your AWS Console, set up Amazon Q Developer in Chat Applications (AWS Chatbot) to use SNS topic integration for investigation findings forwarding. If you already have a chat client configured and want to reuse it, go to the 'Configured clients' setting in Amazon Q Developer in chat applications (previously AWS Chatbot) console, edit the 'Notifications' section so that it includes the "cwintegrationTopic" SNS topic. See [configure integration between notifications and AWS Chatbot](https://docs.aws.amazon.com/chatbot/latest/adminguide/notifications.html) for more details. You can skip the rest of the steps.

1. In AWS Console, go to Amazon Q Developer in chat applications (previously AWS Chatbot) console
2. Create a new client by clicking the 'Configure new client' button.
3. Select the type of client of your preference from the drop-down menu (Amazon Chime, Microsoft Teams, or Slack) and click 'configure' button.
4. Select your Chime/Teams/Slack workspace and allow AWS to authenticate for configuration, you may be redirected to the respective provider site to complete authentication steps. See [Getting started with Amazon Q Developer in chat applications](https://docs.aws.amazon.com/chatbot/latest/adminguide/getting-started.html) for more details about how to set up workspace of different types.
5. In AWS console, go to the newly created client workspace under 'Configured clients', click 'Configure new channel' button to start the chat channel configuration flow.
6. In the configuration flow, complete the basic fields with your specific preference in 'Configuration details' and 'Slack/Teams/Chime channel' sections.
7. In 'Permissions' section, provide an AWS Identity and Access Management (IAM) role name in the 'Role name' field if you prefer AWS create a new role automatically. You can leave the rest of settings with their default values.
8. In "Notifications" section, make sure you choose 'us-east-1' as the region and choose 'cwIntegrationTopic' from 'Topic1' drop-down.
9. Click 'Configure' button to complete the setup process.

## Configure CloudWatch Investigations
If you have previously set up CloudWatch Investigations in your account and region, go to step 4 directly.

1. In CloudWatch console, go to 'Configuration' under 'AI Operations', make sure you are in 'us-east-1' region
2. If you have never set up CloudWatch Investigations for the region, the "Pending initial configuration" pane shows, click the 'Configure for this account' button to configure it for the first time.
3. You can leave default setting as is and click 'Create investigation group' button, this will complete the configuration with the basic settings. See [CloudWatch investigations – Get started](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Investigations-get-started.html) for more details about the settings.
4. Click into 'Configuration' under 'AI Operations' and finish the optional configuration by adding the SNS topic under 'Chat integration' section. Make sure you select the correct SNS topic (one ending with 'cwIntegrationTopic'), click 'done' and the configuration update takes effect automatically.
5. Go to 'All alarms' under 'Alarms' in CloudWatch console, edit the 'API-Gateway-5XX-Errors' alarm by selecting the alarm and clicking 'Edit' from the 'Actions' drop-down. This alarm was already created by the steps from the Deploy the Solution section.
6. Keep clicking 'Next' button until the step that includes the 'Investigation action' setting, add an 'Investigation' action pointing to the default investigation group created in step 4. Continue on by clicking 'Next' button then finally 'Update alarm' button.

## Test the Solution
### Trigger CloudWatch Investigations using test workload
The following steps are for generating a scenario to simulate traffic against the Sample Workload set up in the Deploy the Solution section. If you have other ways of generating load, it will work too and you can skip the steps.

1. In the solution's project folder, open 'request_generator.py' file in 'test' directory, update line 8 with the test workload API URL, the URL can be found in CloudFormation console from the 'intelligent-operations-test-stack' Outputs section.
2. Make sure 'aiohttp' package is installed in your local Python environment, you can install it by running the following CLI commands:
   ```bash
   # Change directory to 'test' under project folder
   cd test
   
   # Create a virtual environment
   python -m venv .venv
   
   # Activate the virtual environment
   # On macOS/Linux:
   source .venv/bin/activate
   # On Windows:
   .venv\Scripts\activate
   
   # Ensure pip is available
   python -m ensurepip --upgrade
   
   # Install required packages
   python -m pip install -r requirements.txt --force-reinstall
   ```

3. Run 'request_generator.py', this will generate 10 concurrent requests to the API Gateway endpoint to simulate high error rates and trigger the CloudWatch Investigations flow.
   ```bash
   python request_generator.py
   ```

4. Wait for a few minutes, go to CloudWatch console, under "All alarms" you should see the 'API-Gateway-5XX-Errors' alarm has been triggered, and in 'Investigations' under 'AI Operations', a new investigation has just started.

## Running the Speech-to-Speech Model Streaming Server
1. Go to CloudFormation console and click into 'intelligent-operations-test-stack' stack, locate 'MessagesBucketName' under 'Outputs', take note of the bucket name value.
2. In your CLI terminal, find and take note of your CloudWatch Investigations group ID by running the following command.
   ```bash
   aws aiops list-investigation-groups --region us-east-1
   # the investigation group id is the last segment of the output ARN, 
   # e.g. arn:aws:aiops:us-east-1:123456789012:investigation-group/ThisPartIsTheId
   ```

3. In the solution's project folder, open the .env.example file with any text editor and update it with your specific resource IDs, save the file and renamed it as .env:
   - `Q_INVESTIGATION_BUCKET`: Your S3 bucket name found in step 1.
   - `INVESTIGATION_GROUP_ID`: the investigation group ID noted from in step 2.

4. Install dependencies by running the CLI command:
   ```bash
   npm install # IMPORTANT – make sure current working directory is the project root, 'cd' into the directory if it is not
   ```

5. Build the Streaming Server by running the CLI command:
   ```bash
   npm run build
   ```

6. Start the streaming server:
   ```bash
   npm run start
   # run 'npm run dev' if you encountered issues and needs hints
   ```

By completing the steps, you have just started a speech-to-speech streaming server on your local machine that can be accessed by a web browser to interact with your operational investigations.

## Test User Interaction
1. Use a web browser to access the application at http://localhost:5173. The web UI is tested to work on Chrome and Safari
2. Make sure you allow your web browser to access your microphone device when asked by popup windows
3. Follow the following user speech script with example questions to go through the test interaction with the voice-enabled personal assistant. You can also find the sample questions in '/test/questions.txt' file from the code repository.

```
User: "Hi there, who are you?"

User: "Some users just reported problems using my application can you check if there is anything wrong?"

User: "The name of the application is called my-super-workload."

User: "My bad, actually the name is my-production-workload."

User: "When did the issue occur?"

User: "What does it mean the function is throttled?"

User: "Okay, what's your recommendation?"

User: "Okay, let's go increase that lambda concurrency limit."

User: "Can you help me with another request?"

User: "Can you also check if there's anything wrong with my test workload?"

User: "Okay, thank you, bye for now."
```

By completing the steps, you simulated a simple test workload (Amazon API Gateway + AWS Lambda) receiving too many user requests and exhausting its reserved concurrency limit, causing HTTP 5XX errors. When errors exceeded the alarm threshold, a CloudWatch alarm triggered an automatic CloudWatch investigation. Without having to check any observability tools and manually troubleshoot, you then used speech-to-speech interaction powered by Amazon Nova Sonic in Amazon Bedrock to learn incident insights, root causes (Lambda function throttled), all automatically analyzed by CloudWatch Investigations. Finally you instructed the Nova Sonic powered assistant to apply remediation by executing a predefined AWS Systems Manager Automation runbook that automates an increase of the Lambda function's concurrency limit that relieves the throttling.

## Cleaning up
Delete the CloudFormation stack to clean up all resources, including the S3 bucket used, by running the following CLI command:
```bash
aws cloudformation delete-stack \
--stack-name intelligent-operations-test-stack \
--region us-east-1
```
