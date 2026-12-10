import { missingPageMarkup } from "@/lib/ui/missing-page";

export default function NotFoundPage() {
  return <div dangerouslySetInnerHTML={{ __html: missingPageMarkup() }}/>;
}
