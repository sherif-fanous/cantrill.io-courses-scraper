# cantrill.io Courses Scraper

## Introduction

Welcome to cantrill.io Courses Scraper.

This simple Serverless application scrapes Adrian Cantrill's AWS courses to
generate an output `index.html` file and upload it to an S3 bucket hosting a
static website.

The content in the generated `index.html` file addresses a host of the
freqeuntly asked question regarding Adrian's courses.

The solution is currently deployed and can be viewed by visting
<https://cantrill.io.i-aws.cloud>

## Architecture

![Architecture](https://i.imgur.com/B0svvCd.png)

## Deployment

Requires the AWS CLI and AWS SAM CLI.

```sh
cp .deploy.env.example .deploy.env   # once; fill in AWS profile/region
./deploy.sh Dev                      # or Prod
```

The Lambda reads `config_files/*.json` and `templates/*` from the website S3
bucket, so `deploy.sh` syncs those along with the code.
