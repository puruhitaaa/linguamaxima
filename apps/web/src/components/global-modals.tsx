import React, {
  Suspense,
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

import { useLanguagePair } from "@/lib/language-context";

const LazyGenerateStoryDialog = React.lazy(async () => {
  const mod = await import("@/components/generate-story-dialog");
  return { default: mod.GenerateStoryDialog };
});

const LazyLearningJourneyModal = React.lazy(async () => {
  const mod = await import("@/components/learning-journey-modal");
  return { default: mod.LearningJourneyModal };
});

const LazyLanguagePairModal = React.lazy(async () => {
  const mod = await import("@/components/language-pair-modal");
  return { default: mod.LanguagePairModal };
});

interface GlobalModalsContextValue {
  openGenerateStory: () => void;
  openLanguagePair: () => void;
  openLearningJourney: () => void;
}

const GlobalModalsContext = createContext<GlobalModalsContextValue | null>(
  null
);

export function GlobalModalsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isSelectorOpen, setIsSelectorOpen } = useLanguagePair();
  const [storyOpen, setStoryOpen] = useState(false);
  const [journeyOpen, setJourneyOpen] = useState(false);

  const openGenerateStory = useCallback(() => setStoryOpen(true), []);
  const openLearningJourney = useCallback(() => setJourneyOpen(true), []);
  const openLanguagePair = useCallback(
    () => setIsSelectorOpen(true),
    [setIsSelectorOpen]
  );

  const value = useMemo(
    () => ({
      openGenerateStory,
      openLanguagePair,
      openLearningJourney,
    }),
    [openGenerateStory, openLanguagePair, openLearningJourney]
  );

  return (
    <GlobalModalsContext.Provider value={value}>
      {children}
      <Suspense fallback={null}>
        {storyOpen ? (
          <LazyGenerateStoryDialog
            onOpenChange={setStoryOpen}
            open={storyOpen}
          />
        ) : null}
        {journeyOpen ? (
          <LazyLearningJourneyModal
            onOpenChange={setJourneyOpen}
            open={journeyOpen}
          />
        ) : null}
        {isSelectorOpen ? (
          <LazyLanguagePairModal
            onOpenChange={setIsSelectorOpen}
            open={isSelectorOpen}
          />
        ) : null}
      </Suspense>
    </GlobalModalsContext.Provider>
  );
}

export function useGlobalModals(): GlobalModalsContextValue {
  const ctx = useContext(GlobalModalsContext);
  const { setIsSelectorOpen } = useLanguagePair();
  return useMemo(
    () =>
      ctx ?? {
        openGenerateStory: () => {
          throw new Error(
            "openGenerateStory called outside GlobalModalsProvider"
          );
        },
        openLanguagePair: () => setIsSelectorOpen(true),
        openLearningJourney: () => {
          throw new Error(
            "openLearningJourney called outside GlobalModalsProvider"
          );
        },
      },
    [ctx, setIsSelectorOpen]
  );
}
