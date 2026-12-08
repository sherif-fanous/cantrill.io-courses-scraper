#!/usr/bin/env bash
set -euo pipefail

ENV="${1:-}"

if [[ "$ENV" != "Dev" && "$ENV" != "Prod" ]]; then
  echo "Usage: ./deploy.sh Dev|Prod" >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")" && pwd)"

# shellcheck source=/dev/null
source "$ROOT/.deploy.env"
export AWS_PROFILE AWS_REGION

: "${ALARM_EMAIL:?Set ALARM_EMAIL in .deploy.env}"

ARTIFACTS_BUCKET="cantrill.io-courses-scraper-cloudformation-artifacts"
ZIP_KEY="cantrill.io-courses-scraper.zip"
TEMPLATE="$ROOT/cloudformation/template.yaml"
STACK="CantrillCoursesScraperApp${ENV}"
FUNCTION="CantrillCoursesScraper${ENV}"

SITE_BUCKET="$(
  aws cloudformation list-exports \
    --query "Exports[?Name=='CantrillCoursesScraperS3BucketName${ENV}'].Value" \
    --output text
)"

BUILD_DIR="$(mktemp -d)"
ZIP_FILE="$BUILD_DIR.zip"
CFN_ERR="$(mktemp)"

trap 'rm -rf "$BUILD_DIR" "$ZIP_FILE" "$CFN_ERR"' EXIT

echo "Building zip"

rsync -a \
  --exclude node_modules \
  --exclude .eslintrc.json \
  --exclude jsconfig.json \
  --exclude .gitignore \
  "$ROOT/src/" "$BUILD_DIR/"

(
  cd "$BUILD_DIR"
  npm ci --omit=dev --silent
  zip -qr "$ZIP_FILE" .
)

echo "Uploading artifacts"

aws s3 cp "$ZIP_FILE" "s3://$ARTIFACTS_BUCKET/$ZIP_KEY" --quiet
aws s3 cp "$TEMPLATE" "s3://$ARTIFACTS_BUCKET/template.yaml" --quiet

echo "Updating stack $STACK"

if aws cloudformation update-stack \
  --stack-name "$STACK" \
  --template-body "file://$TEMPLATE" \
  --capabilities CAPABILITY_IAM \
  --parameters \
  ParameterKey=Environment,UsePreviousValue=true \
  ParameterKey=ScheduleExpression,UsePreviousValue=true \
  "ParameterKey=AlarmEmail,ParameterValue=$ALARM_EMAIL" \
  >/dev/null 2>"$CFN_ERR"; then
  aws cloudformation wait stack-update-complete --stack-name "$STACK"
elif ! grep -q "No updates are to be performed" "$CFN_ERR"; then
  cat "$CFN_ERR" >&2
  exit 1
fi

echo "Updating function code $FUNCTION"

aws lambda update-function-code \
  --function-name "$FUNCTION" \
  --s3-bucket "$ARTIFACTS_BUCKET" \
  --s3-key "$ZIP_KEY" \
  >/dev/null

aws lambda wait function-updated-v2 --function-name "$FUNCTION"

echo "Uploading config_files/ and templates/ to s3://$SITE_BUCKET"

aws s3 sync "$ROOT/config_files" "s3://$SITE_BUCKET/config_files" --quiet
aws s3 sync "$ROOT/templates" "s3://$SITE_BUCKET/templates" --quiet

echo "Invoking $FUNCTION"

aws lambda invoke \
  --function-name "$FUNCTION" \
  --cli-read-timeout 120 \
  --query '[StatusCode,FunctionError]' \
  --output text \
  /dev/null

if [[ "$ENV" == "Prod" && -n "${CLOUDFRONT_DISTRIBUTION_ID:-}" ]]; then
  echo "Invalidating CloudFront"

  AWS_REGION=us-east-1 aws cloudfront create-invalidation \
    --distribution-id "$CLOUDFRONT_DISTRIBUTION_ID" \
    --paths '/*' \
    >/dev/null
fi

echo "Done"
