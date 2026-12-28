/** Written by hand: keep it in step with the files in apps/api/migrations. */
export type Schema = {
  app_meta: AppMetaTable;
};

type AppMetaTable = {
  key: string;
  value: string;
};
