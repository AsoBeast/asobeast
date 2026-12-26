import { Children, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { KeywordMover } from "@asobeast/shared";
import { daysPeriod } from "./mover-change";
import { MoverList } from "./MoverList";

const mover = (over: Partial<KeywordMover>): KeywordMover => ({
  keywordId: "kw-1",
  text: "focus timer",
  from: 14,
  fromDepth: 200,
  to: null,
  toDepth: 200,
  ...over,
});

const render = (movers: KeywordMover[]) =>
  renderToStaticMarkup(
    <MoverList
      movers={movers}
      period={daysPeriod(7)}
      empty="Nothing moved"
      hrefOf={() => "/rankings"}
      lead={(entry) => <bdi>{entry.text}</bdi>}
    />,
  );

describe("MoverList", () => {
  it("reads a side whose search lists no apps as No apps", () => {
    const markup = render([
      mover({ toResultCount: 0 }),
      mover({ from: null, fromResultCount: 0, to: 9 }),
    ]);

    expect(markup).toContain(">No apps</span>");
    expect(markup).toContain(">9</span>");
  });

  it("keeps the bound on a side without a result count", () => {
    expect(render([mover({})])).toContain("&gt;200</span>");
    expect(render([mover({ to: 9 })])).toContain(">9</span>");
  });
});

describe("MoverList with a keyword tracked after the from day", () => {
  const added = { ...mover({ from: null, to: 9 }), fromDepth: null };
  const markup = renderToStaticMarkup(
    <MoverList
      movers={[added]}
      period={daysPeriod(7)}
      empty="Nothing moved"
      hrefOf={() => "/rankings"}
      lead={(entry) => <bdi>{entry.text}</bdi>}
    />,
  );

  it("prints New for a keyword tracked after the from day", () => {
    expect(markup).toContain(">New → </span>");
  });

  it("names a new keyword in the change label", () => {
    expect(markup).toContain(">new keyword</span>");
    expect(markup).toContain(">new</span>");
  });
});

describe("MoverList row keys", () => {
  const rowKeys = (node: ReactNode): (string | null)[] =>
    Children.toArray(node).flatMap((child) => {
      if (!isValidElement<{ children?: ReactNode }>(child)) return [];
      return child.type === "li" ? [child.key] : rowKeys(child.props.children);
    });

  const keysOf = (hrefOf?: (entry: { appId: string }) => string) =>
    rowKeys(
      MoverList({
        movers: ["app-1", "app-2"].map((appId) => ({ ...mover({}), appId })),
        period: daysPeriod(7),
        empty: "Nothing moved",
        hrefOf,
        lead: (entry) => <bdi>{entry.text}</bdi>,
      }),
    );

  it("tells apart one keyword that moved in two apps", () => {
    const keys = keysOf(({ appId }) => `/apps/${appId}/rankings`);

    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
  });
});

describe("MoverList without links", () => {
  it("lets a keyword that wraps make its row taller", () => {
    const markup = renderToStaticMarkup(
      <MoverList
        movers={[mover({})]}
        period={daysPeriod(7)}
        empty="Nothing moved"
        lead={(entry) => <bdi>{entry.text}</bdi>}
      />,
    );

    expect(markup).not.toContain("<a ");
    expect(markup).toMatch(/[\s"]min-h-9[\s"]/);
    expect(markup).not.toMatch(/[\s"]h-9[\s"]/);
  });
});
