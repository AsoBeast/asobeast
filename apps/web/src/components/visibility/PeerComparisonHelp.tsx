import { InfoTip } from "@/components/ui/info-tip";
import { PEER_COMPARISON_GUIDE } from "./visibility-help";

export function PeerComparisonHelp() {
  return (
    <InfoTip
      label="About the peer comparison"
      title="How the peer comparison is drawn"
      summary="The share of your keywords in this market where you hold a top 10 place, beside the same share for the apps that most often sit in those top 10s."
    >
      <p className="text-muted-foreground">
        Both lines are drawn back from the share on their last day, so they move
        only when a checked keyword gains or loses a top 10 place. Adding or
        pausing keywords never moves them.
      </p>
      <p className="text-muted-foreground">
        When your line falls and the peers&apos; line holds, the fall looks like
        your own. When more than half of the peers fall at least half as far as
        you, the search results of the market moved.
      </p>
      <a
        href={PEER_COMPARISON_GUIDE}
        target="_blank"
        rel="noreferrer"
        className="font-medium text-foreground link-underline"
      >
        Read how the peer comparison is counted
      </a>
    </InfoTip>
  );
}
