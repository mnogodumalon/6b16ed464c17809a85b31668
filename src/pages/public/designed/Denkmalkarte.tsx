// Generated from the plan — the page „denkmalkarte“: its workings are the hook, its look the block list.
import { DesignedPage, type BlockDrawers } from '@/components/public/DesignedPage';
import { DesignedList } from '@/components/public/DesignedList';
import { PAGE_BLOCKS } from '@/config/designs';
import { useDenkmalkartePage } from '@/lib/journey/pages/Denkmalkarte';

// the drawers of the block types this page has — nothing else is loaded with it
const DRAW = { list: DesignedList } as unknown as BlockDrawers;

export default function Denkmalkarte() {
  return <DesignedPage slug="denkmalkarte" blocks={PAGE_BLOCKS['denkmalkarte']} page={useDenkmalkartePage()} draw={DRAW} />;
}
