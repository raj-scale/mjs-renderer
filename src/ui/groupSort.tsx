import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { ReactNode } from "react";
import type { Meta } from "../model/presentation";
import { useSetup } from "./useSetup";

/**
 * Drag-and-drop context that re-sequences groups. The Groups and Sequence tabs both use it, so
 * dragging works the same in either place. Mouse: drag the handle. Keyboard: focus the handle,
 * Space to pick up, arrow keys to move, Space to drop.
 */
export function GroupSortContext({ meta, children }: { meta: Meta; children: ReactNode }) {
  const moveGroup = useSetup((s) => s.moveGroup);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    moveGroup(
      meta.groups.findIndex((g) => g.id === e.active.id),
      meta.groups.findIndex((g) => g.id === e.over!.id),
    );
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={meta.groups.map((g) => g.id)} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}
