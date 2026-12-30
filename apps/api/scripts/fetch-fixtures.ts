import { existsSync } from "node:fs";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

type Study = { protocolSection: { identificationModule: { nctId: string } } };

const API_URL = "https://clinicaltrials.gov/api/v2/studies";
const FOLDER = fileURLToPath(new URL("../../../evals/fixtures/ctgov", import.meta.url));

const FIXED_STUDY_ID = "NCT07167693";
// The fixed study counts as the first of the five on type 2 diabetes.
const SEARCHES = [
  { condition: "type 2 diabetes", count: 4 },
  { condition: "breast cancer", count: 5 },
  { condition: "asthma", count: 5 },
  { condition: "depression", count: 5 },
  { condition: "hypertension", count: 5 },
];
// The last search must skip up to 20 studies already picked and still find five.
const PAGE_SIZE = "25";
const FIELDS = [
  "NCTId",
  "BriefTitle",
  "Condition",
  "OverallStatus",
  "EligibilityCriteria",
  "Sex",
  "MinimumAge",
  "MaximumAge",
  "StdAge",
  "LastUpdatePostDate",
].join(",");

const DELAY_MS = 1000;
const TIMEOUT_MS = 30_000;

async function main(): Promise<void> {
  const existing = await countStudies();
  if (existing > 0) {
    console.log(`Nothing to do: ${existing} studies already in ${FOLDER}`);
    console.log("To download again, delete the folder first.");
    return;
  }
  // Writing starts only after every request has succeeded.
  const studies = await downloadStudies();
  await saveStudies(studies);
  console.log(`Saved ${studies.size} studies in ${FOLDER}`);
}

async function countStudies(): Promise<number> {
  if (!existsSync(FOLDER)) return 0;
  const names = await readdir(FOLDER);
  return names.filter((name) => name.endsWith(".json")).length;
}

async function downloadStudies(): Promise<Map<string, Study>> {
  const fixed = (await getJson(`/${FIXED_STUDY_ID}`, {})) as Study;
  const picked = new Map([[idOf(fixed), fixed]]);
  for (const { condition, count } of SEARCHES) {
    await sleep(DELAY_MS);
    const found = await searchStudies(condition);
    // The same study can answer two searches.
    const fresh = found.filter((study) => !picked.has(idOf(study))).slice(0, count);
    if (fresh.length < count) throw new Error(`Too few new studies for "${condition}"`);
    for (const study of fresh) picked.set(idOf(study), study);
  }
  return picked;
}

async function searchStudies(condition: string): Promise<Study[]> {
  const page = await getJson("", {
    "query.cond": condition,
    "filter.overallStatus": "RECRUITING",
    sort: "@relevance",
    pageSize: PAGE_SIZE,
  });
  return (page as { studies: Study[] }).studies;
}

async function getJson(path: string, params: Record<string, string>): Promise<unknown> {
  const url = `${API_URL}${path}?${new URLSearchParams({ ...params, fields: FIELDS })}`;
  const response = await fetch(url, {
    headers: { "User-Agent": "fixture-fetch/1.0" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  return response.json();
}

async function saveStudies(studies: Map<string, Study>): Promise<void> {
  await mkdir(FOLDER, { recursive: true });
  for (const [id, study] of studies) {
    await writeFile(join(FOLDER, `${id}.json`), `${JSON.stringify(study, null, 2)}\n`);
  }
}

function idOf(study: Study): string {
  return study.protocolSection.identificationModule.nctId;
}

try {
  await main();
} catch (error) {
  console.error("Could not fetch the fixtures:", error);
  process.exitCode = 1;
}
