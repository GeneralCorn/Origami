import { Hero } from "@/components/site/hero";
import { ScreenshotFrame } from "@/components/site/screenshot-frame";
import { HowItWorks } from "@/components/site/how-it-works";
import { Privacy } from "@/components/site/privacy";
import { Roadmap } from "@/components/site/roadmap";
import { Install } from "@/components/site/install";

export default function Home() {
  return (
    <main>
      <Hero />
      <ScreenshotFrame />
      <HowItWorks />
      <Privacy />
      <Roadmap />
      <Install />
    </main>
  );
}
