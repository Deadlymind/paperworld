import { appManifest } from "@/kit/manifest";
import { product } from "@/site/product";

export const dynamic = "force-static";
export default () => appManifest("paperworld", { description: product.headline, themeColor: "#bee1f4", backgroundColor: "#bee1f4" });
