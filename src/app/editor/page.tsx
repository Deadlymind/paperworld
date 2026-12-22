import { pageMetadata } from "@/site/meta";
import { waitForWork } from "@/site/product";
import { Workshop } from "@/workshop/Workshop";

export const metadata = pageMetadata("/editor/", "Workshop", "Colour a paper model, set its size and print the sheets, or save them as PDF or SVG.");

export default function Page() {
  return (
    <>
      <script>{waitForWork}</script>
      <Workshop />
    </>
  );
}
