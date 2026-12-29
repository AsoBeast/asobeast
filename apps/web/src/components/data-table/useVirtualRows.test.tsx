import { useRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { useVirtualRows, VirtualRowSpacer } from "./useVirtualRows";

const MANY = 200;

function RowsFixture({
  count,
  initialHeight,
}: {
  count: number;
  initialHeight?: number;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const rows = Array.from({ length: count }, (_, index) => ({
    id: `row-${index}`,
  }));
  const { virtualize, visible, before, after, measureElement } = useVirtualRows(
    {
      rows,
      scrollRef,
      initialHeight,
    },
  );
  return (
    <table>
      <tbody>
        <VirtualRowSpacer height={before} columnCount={2} />
        {visible.map(({ index, row }) => (
          <tr
            key={row.id}
            ref={virtualize ? measureElement : undefined}
            data-index={index}
          >
            <td>{row.id}</td>
          </tr>
        ))}
        <VirtualRowSpacer height={after} columnCount={2} />
      </tbody>
    </table>
  );
}

describe("useVirtualRows", () => {
  it("renders every row without a spacer when the table is small", () => {
    const html = renderToStaticMarkup(<RowsFixture count={5} />);

    expect(html.match(/data-index=/g)).toHaveLength(5);
    expect(html).toContain('data-index="4"');
    expect(html).not.toContain("aria-hidden");
  });

  it("renders no rows when virtualizing with no initial height", () => {
    const html = renderToStaticMarkup(<RowsFixture count={MANY} />);

    expect(html).not.toContain("data-index=");
    expect(html).not.toContain("aria-hidden");
  });

  it("renders a bounded window from the first row when given an initial height", () => {
    const html = renderToStaticMarkup(
      <RowsFixture count={MANY} initialHeight={600} />,
    );
    const window = html.match(/data-index=/g) ?? [];

    expect(window.length).toBeGreaterThan(0);
    expect(window.length).toBeLessThan(MANY / 4);
    expect(html).toMatch(/data-index="0"[^>]*>(?:(?!<\/tr>).*?)row-0/);
    expect(html).not.toContain(`data-index="${MANY - 1}"`);
    expect(html.match(/aria-hidden/g)).toHaveLength(1);
  });
});
