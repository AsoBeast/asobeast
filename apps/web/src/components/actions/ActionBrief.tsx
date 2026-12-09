import { Fragment } from "react";
import { LocalTime } from "@/components/layout/LocalTime";
import type { MomentPart } from "@/lib/moment-phrase";
import type { BriefSegment, BriefPart } from "./action-brief";

function SegmentText({ value }: { value: string | MomentPart }) {
  return typeof value === "string" ? (
    <span>{value}</span>
  ) : (
    <LocalTime value={value.moment} form={value.form} />
  );
}

function Segment({ segment }: { segment: BriefSegment }) {
  if (typeof segment === "object" && "strong" in segment) {
    return (
      <span className="font-medium text-foreground">
        <SegmentText value={segment.strong} />
      </span>
    );
  }
  return <SegmentText value={segment} />;
}

export function ActionBrief({ parts }: { parts: readonly BriefPart[] }) {
  return parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 ? <span aria-hidden> · </span> : null}
      <span>
        {part.map((segment, at) => (
          <Segment key={at} segment={segment} />
        ))}
      </span>
    </Fragment>
  ));
}
