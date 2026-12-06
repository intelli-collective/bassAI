export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "scope-enum": [2, "always", ["s1-engine", "s2-capture", "s3-records", "s4-outputs", "contracts", "shared", "infra", "docs"]],
    "scope-empty": [2, "never"],
    "header-max-length": [2, "always", 72],
  },
};
