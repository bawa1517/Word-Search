import { Vector, VECTORS, Coordinate } from '../types';

const MIN_DRAG_THRESHOLD = 15; // minimum pixels before snapping

export class DragHandler {

    /**
     * Determine the snapped vector based on pan deltas.
     * Returns null if minimum drag threshold isn't met.
     */
    public static getSnappedVector(dx: number, dy: number): Vector | null {
        const distance = Math.sqrt(dx * dx + dy * dy);
        if (distance < MIN_DRAG_THRESHOLD) {
            return null; // Don't snap near origin to avoid jitter
        }

        const angle = Math.atan2(dy, dx) * (180 / Math.PI);
        // Normalize angle to [0, 360]
        const normalizedAngle = (angle < 0 ? angle + 360 : angle);

        // 8 octants based on 45 degree segments
        // We map back to the 4 base vectors. Reverse movement is just the negative vector.
        if (normalizedAngle >= 337.5 || normalizedAngle < 22.5) return [0, 1];   // Right (VECTORS[0])
        if (normalizedAngle >= 22.5 && normalizedAngle < 67.5) return [1, 1];     // Down-Right (VECTORS[2])
        if (normalizedAngle >= 67.5 && normalizedAngle < 112.5) return [1, 0];    // Down (VECTORS[1])
        if (normalizedAngle >= 112.5 && normalizedAngle < 157.5) return [1, -1];  // Down-Left (VECTORS[3])
        if (normalizedAngle >= 157.5 && normalizedAngle < 202.5) return [0, -1];  // Left -> reversed V0
        if (normalizedAngle >= 202.5 && normalizedAngle < 247.5) return [-1, -1]; // Up-Left -> reversed V2
        if (normalizedAngle >= 247.5 && normalizedAngle < 292.5) return [-1, 0];  // Up -> reversed V1
        if (normalizedAngle >= 292.5 && normalizedAngle < 337.5) return [-1, 1];  // Up-Right -> reversed V3

        return null;
    }

    /**
     * Compute the cells that lie strictly along the snapped vector.
     */
    public static calculatePath(startPoint: Coordinate, currentPoint: Coordinate, gridRows: number, gridCols: number, snappedVector: Vector): Coordinate[] {
        const path: Coordinate[] = [];
        const [dr, dc] = snappedVector;

        let steps = 0;
        if (dr !== 0 && dc !== 0) {
            steps = Math.max(0, Math.min(Math.round(Math.abs(currentPoint.row - startPoint.row)), Math.round(Math.abs(currentPoint.col - startPoint.col))));
        } else if (dr !== 0) {
            steps = Math.max(0, Math.round((currentPoint.row - startPoint.row) / dr));
        } else if (dc !== 0) {
            steps = Math.max(0, Math.round((currentPoint.col - startPoint.col) / dc));
        }

        for (let i = 0; i <= steps; i++) {
            const r = startPoint.row + i * dr;
            const c = startPoint.col + i * dc;
            if (r >= 0 && r < gridRows && c >= 0 && c < gridCols) {
                path.push({ row: r, col: c });
            } else {
                break;
            }
        }

        return path;
    }
}
