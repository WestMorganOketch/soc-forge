export type SeedModule = { id: string; slug: string };

export type StaleModuleStore = {
  listModules(pathId: string): Promise<SeedModule[]>;
  retireLessons(moduleId: string): Promise<void>;
  retireLabs(moduleId: string): Promise<void>;
  retireModule(moduleId: string): Promise<void>;
};

export async function prepareIntermediateReseed(
  pathId: string,
  store: StaleModuleStore,
) {
  const modules = await store.listModules(pathId);

  for (const existingModule of modules) {
    await store.retireLessons(existingModule.id);
    await store.retireLabs(existingModule.id);
    await store.retireModule(existingModule.id);
  }
}
