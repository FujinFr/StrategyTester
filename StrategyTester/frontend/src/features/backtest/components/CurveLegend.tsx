// CurveLegend — which line is which, above a chart that draws one curve against a dashed reference.
import './CurveLegend.css';

export default function CurveLegend({ line, reference }: { line: string; reference: string }) {
  return (
    <p className="st-legend">
      <span className="st-legend__item">{line}</span>
      <span className="st-legend__item st-legend__item--reference">{reference}</span>
    </p>
  );
}
