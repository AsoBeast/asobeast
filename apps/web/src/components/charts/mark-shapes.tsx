export const ReleaseShape = () => <path d="M5 0 10 5 5 10 0 5Z" />;

export const VisualsShape = ({ surface }: { surface: string }) => (
  <circle
    cx="5"
    cy="5"
    r="3.25"
    fill={surface}
    stroke="currentColor"
    strokeWidth="2"
  />
);
