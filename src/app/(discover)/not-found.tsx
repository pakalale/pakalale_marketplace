import { NotFoundView } from "@/components/system/SystemStates";

/** Inside the store's frame: its own header and sidebar stay. */
export default function DiscoverNotFound() {
  return <NotFoundView framed />;
}
