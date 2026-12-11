# trialmatch

trialmatch is a demonstration project that matches patient profiles against the eligibility criteria of clinical trials, using public trial registry data (such as ClinicalTrials.gov) and synthetic patient records. It is organized as a pnpm workspace of apps, packages and services.

Status: early scaffolding — workspace only, no packages yet.

Secret scanning: a pre-commit hook runs gitleaks on staged changes; `pnpm install` sets it up.
Install gitleaks first: `brew install gitleaks` (macOS) or see https://github.com/gitleaks/gitleaks#installing.

> A demonstration project. Not a medical device. Uses public or synthetic data only; never put real patient data in this repository.
