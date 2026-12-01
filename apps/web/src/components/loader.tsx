import { Loader2 } from "lucide-react";

export default function Loader() {
  return (
    <output
      aria-label="Loading"
      className="flex h-full min-h-40 items-center justify-center pt-8 text-muted-foreground"
    >
      <Loader2 className="animate-spin" />
    </output>
  );
}
