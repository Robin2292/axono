// 右下角的缩放控件：放大、缩小、适配全图
import { useReactFlow } from "@xyflow/react";
import { Icon } from "./icons";

export function ZoomControls({ onFit }: { onFit: () => void }) {
  const rf = useReactFlow();
  return (
    <div className="zoom-controls" role="group" aria-label="缩放">
      <button type="button" onClick={() => void rf.zoomIn({ duration: 200 })} title="放大（⌘ +）" aria-label="放大">
        <Icon name="plus" />
      </button>
      <button type="button" onClick={() => void rf.zoomOut({ duration: 200 })} title="缩小（⌘ −）" aria-label="缩小">
        <Icon name="minus" />
      </button>
      <button type="button" onClick={onFit} title="适配全图（0）" aria-label="适配全图">
        <Icon name="fit" />
      </button>
    </div>
  );
}
