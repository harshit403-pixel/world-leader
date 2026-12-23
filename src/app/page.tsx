import Game from "@/components/Game";
import { getState } from "@/lib/game";

export const dynamic = "force-dynamic";
export default async function Page() {
  return <Game initial={await getState()} />;
}
