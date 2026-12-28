export const REDACT_PATHS = [
  "req.headers.authorization",
  'req.headers["x-api-key"]',
  "password",
  "apiKey",
  "*.password",
  "*.apiKey",
  // NativeLogger puts objects logged after the message under "params", one level further down.
  "params.*.password",
  "params.*.apiKey",
];
