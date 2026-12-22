import { Gluing } from "@/home/Gluing";
import { Rocks } from "@/home/Rocks";
import { Shelf } from "@/home/Shelf";
import { Size } from "@/home/Size";
import { HomeState } from "@/home/state";
import { Table } from "@/home/Table";
import { product } from "@/site/product";
import "@/home/home.css";

const facts = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: product.name,
  url: product.url,
  description: product.description,
  applicationCategory: "DesignApplication",
  operatingSystem: "Any",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

export default function Page() {
  return (
    <HomeState>
      <script type="application/ld+json">{JSON.stringify(facts)}</script>
      <Table />
      <Gluing />
      <Size />
      <Rocks />
      <Shelf />
    </HomeState>
  );
}
