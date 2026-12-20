import 'server-only';

import type { CategoryNode } from '@eco/shared';

import { getCategories } from '@/lib/catalog-api';
import { pick } from '@/lib/localized';

export type CategoryOption = { id: string; label: string };

/** "Fashion › Trousers": every category is selectable, parents first. */
export async function categoryOptions(
  locale: string,
): Promise<CategoryOption[]> {
  return flatten(await getCategories(), locale);
}

function flatten(
  nodes: CategoryNode[],
  locale: string,
  trail: string[] = [],
): CategoryOption[] {
  return nodes.flatMap((node) => {
    const path = [...trail, pick(node.name, locale).value];
    return [
      { id: node.id, label: path.join(' › ') },
      ...flatten(node.children, locale, path),
    ];
  });
}
