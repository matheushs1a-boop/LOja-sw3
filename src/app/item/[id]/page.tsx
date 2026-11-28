import { ItemDetailView } from "@/components/ItemDetailView";

export default function ItemPage({ params }: { params: { id: string } }) {
  return <ItemDetailView id={Number(params.id)} />;
}
