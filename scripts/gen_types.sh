#!/usr/bin/env bash
# Regenerate types from contracts/analysis.schema.json (contract owner only).
set -euo pipefail
cd "$(dirname "$0")/.."
npx --yes json-schema-to-typescript@15 contracts/analysis.schema.json > web/src/shared/analysis.types.ts
datamodel-codegen --input contracts/analysis.schema.json --input-file-type jsonschema \
  --output engine/models_generated.py --output-model-type pydantic_v2.BaseModel
echo "Generated web/src/shared/analysis.types.ts and engine/models_generated.py; reconcile engine/models.py if fields changed."
