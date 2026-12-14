import {
  type PlanCapture,
  type PlanNode,
  diffPlans,
  planShape,
  planWarnings,
  queryKey,
} from './plan-shape';

const KEYWORD_PLAN: PlanNode = {
  'Node Type': 'Nested Loop',
  Plans: [
    {
      'Node Type': 'Index Scan',
      'Relation Name': 'TrackedKeyword',
      'Index Name': 'TrackedKeyword_pkey',
    },
    {
      'Node Type': 'Index Scan',
      'Relation Name': 'KeywordRanking',
      'Index Name': 'KeywordRanking_keywordId_date_idx',
    },
  ],
};

const SPILLING_SEQ_PLAN: PlanNode = {
  'Node Type': 'Sort',
  'Sort Method': 'external merge',
  'Sort Space Type': 'Disk',
  Plans: [{ 'Node Type': 'Seq Scan', 'Relation Name': 'KeywordRanking' }],
};

const SEQ_ON_WORKSPACE: PlanNode = {
  'Node Type': 'Seq Scan',
  'Relation Name': 'Workspace',
};

function withTimings(plan: PlanNode, ms: number): PlanNode {
  return {
    ...plan,
    ...({
      'Actual Total Time': ms,
      'Total Cost': ms * 3,
      'Plan Rows': ms,
    } as object),
    Plans: plan.Plans?.map((child) => withTimings(child, ms)),
  };
}

function asSeqScan(plan: PlanNode): PlanNode {
  return {
    ...plan,
    Plans: plan.Plans?.map((child) =>
      child['Relation Name'] === 'KeywordRanking'
        ? { 'Node Type': 'Seq Scan', 'Relation Name': 'KeywordRanking' }
        : child,
    ),
  };
}

function capture(
  key: string,
  query: string,
  shape: string,
  durationMs = 500,
): PlanCapture {
  return { key, queryKey: query, durationMs, shape, warnings: [] };
}

describe('planShape', () => {
  it('names each node with its relation or index, children after a >', () => {
    expect(planShape(KEYWORD_PLAN)).toBe(
      'Nested Loop>(Index Scan[TrackedKeyword_pkey],Index Scan[KeywordRanking_keywordId_date_idx])',
    );
  });

  it('ignores costs and timings', () => {
    expect(planShape(withTimings(KEYWORD_PLAN, 1))).toBe(
      planShape(withTimings(KEYWORD_PLAN, 900)),
    );
  });

  it('changes when an index scan becomes a seq scan', () => {
    expect(planShape(KEYWORD_PLAN)).not.toBe(
      planShape(asSeqScan(KEYWORD_PLAN)),
    );
  });
});

describe('queryKey', () => {
  it('ignores how the statement is spaced', () => {
    expect(queryKey('SELECT 1\n  FROM x')).toBe(queryKey('SELECT 1 FROM x'));
    expect(queryKey('SELECT 1 FROM x')).toMatch(/^[0-9a-f]{12}$/);
  });
});

describe('planWarnings', () => {
  it('flags a seq scan on a growing table and a sort that spilled', () => {
    expect(planWarnings(SPILLING_SEQ_PLAN)).toEqual([
      'seq scan on KeywordRanking',
      'sort spilled to disk',
    ]);
  });

  it('flags temporary blocks written by any node', () => {
    expect(
      planWarnings({ 'Node Type': 'Hash Join', 'Temp Written Blocks': 12 }),
    ).toEqual(['temporary blocks written to disk']);
  });

  it('says nothing about a seq scan on a small table', () => {
    expect(planWarnings(SEQ_ON_WORKSPACE)).toEqual([]);
  });
});

describe('diffPlans', () => {
  it('reports only a changed shape for the same route and statement', () => {
    expect(
      diffPlans(
        [capture('a', 'q1', 'X'), capture('a', 'q2', 'Y')],
        [
          capture('a', 'q1', 'X'),
          capture('a', 'q2', 'Z'),
          capture('b', 'q3', 'W'),
        ],
      ),
    ).toEqual([{ key: 'a', queryKey: 'q2', before: 'Y', after: 'Z' }]);
  });

  it('compares the plans of a statement a route runs more than once as one set', () => {
    const twice = [capture('a', 'q1', 'X'), capture('a', 'q1', 'Y')];
    expect(diffPlans(twice, [...twice].reverse())).toEqual([]);
    expect(
      diffPlans(twice, [capture('a', 'q1', 'X'), capture('a', 'q1', 'X')]),
    ).toEqual([{ key: 'a', queryKey: 'q1', before: 'X | Y', after: 'X' }]);
  });

  it('ignores a statement under the threshold in both runs, whose plan choice is a coin flip', () => {
    expect(
      diffPlans(
        [capture('a', 'q1', 'X', 0.05)],
        [capture('a', 'q1', 'Y', 0.04)],
      ),
    ).toEqual([]);
  });

  it('reports a statement that crossed the threshold in either run', () => {
    expect(
      diffPlans(
        [capture('a', 'q1', 'X', 0.05)],
        [capture('a', 'q1', 'Y', 900)],
      ),
    ).toHaveLength(1);
  });
});
