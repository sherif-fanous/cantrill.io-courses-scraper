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

STACK="CantrillCoursesScraperApp${ENV}"
FUNCTION="CantrillCoursesScraper${ENV}"

cd "$ROOT"

sam build

sam deploy \
  --stack-name "$STACK" \
  --s3-bucket cantrill.io-courses-scraper-sam-artifacts \
  --s3-prefix "$ENV" \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides "Environment=$ENV" "AlarmEmail=$ALARM_EMAIL" \
  --no-fail-on-empty-changeset

echo "Invoking $FUNCTION"

aws lambda invoke \
  --function-name "$FUNCTION" \
  --cli-read-timeout 120 \
  --query '[StatusCode,FunctionError]' \
  --output text \
  /dev/null

echo "Done"
