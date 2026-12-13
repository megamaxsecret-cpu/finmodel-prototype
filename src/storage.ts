import type { SampleProject } from './types';
import { loadStore, saveStore, type ProjectStore } from './store';

export interface SaveResult {
  ok: boolean;
  error?: string;
}

/**
 * Абстракция хранилища проектов.
 *
 * Сейчас реализована браузерным localStorage. Для продукта достаточно
 * добавить ApiProjectStorage с теми же методами (REST/GraphQL + БД),
 * не меняя UI и работу с версиями.
 */
export interface ProjectStorage {
  load(template: SampleProject): Promise<ProjectStore>;
  save(store: ProjectStore): Promise<SaveResult>;
}

export class BrowserProjectStorage implements ProjectStorage {
  async load(template: SampleProject): Promise<ProjectStore> {
    return loadStore(template);
  }

  async save(store: ProjectStore): Promise<SaveResult> {
    return saveStore(store);
  }
}

export const projectStorage: ProjectStorage = new BrowserProjectStorage();
