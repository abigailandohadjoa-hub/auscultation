import { readdir, readFile, writeFile } from "node:fs/promises";
const dir = new URL("../supabase/migrations/", import.meta.url);
const names = (await readdir(dir))
  .filter((name) => name.endsWith(".sql"))
  .sort();
const content = await Promise.all(
  names.map(
    async (name) =>
      `\n-- ${name}\n${(await readFile(new URL(name, dir), "utf8")).replace(/^begin;\s*$/gim, "").replace(/^commit;\s*$/gim, "")}`,
  ),
);
const bundle = `-- HeartBeat Listener: fresh-project installation. Contains no patient or demonstration data.\n-- Run this file once in an EMPTY Supabase project's SQL editor. Do not also run the individual migrations.\nbegin;\ndo $$ begin if to_regclass('public.workspaces') is not null then raise exception 'Workspace tables already exist. Use unapplied migrations instead of the fresh installation bundle.'; end if; end; $$;\n${content.join("\n")}\ncommit;\n`;
const output = new URL("../supabase/install.sql", import.meta.url);
if (process.argv.includes("--check")) {
  if ((await readFile(output, "utf8")) !== bundle)
    throw new Error(
      "supabase/install.sql is out of date. Run npm run sql:bundle.",
    );
  console.log("SQL bundle matches every migration.");
} else {
  await writeFile(output, bundle);
  console.log(`Generated installation bundle from ${names.length} migrations.`);
}
