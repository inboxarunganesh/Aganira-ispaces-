import type { Metadata } from "next";
import { ExperienceTour } from "@/components/experience/ExperienceTour";

export const metadata: Metadata = {
  title: "The Aganira Experience · Walk through a 4BHK design concept",
  description: "Walk through a 4BHK apartment designed by Aganira iSpaces: foyer, pooja, living and dining, bedrooms, study and kitchen, by day and by night.",
};

export default function ExperiencePage() {
  return <ExperienceTour />;
}
