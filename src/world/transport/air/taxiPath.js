// (FEAT-238 RT5: written by the local model, qwen2.5-coder:7b, plan 1 chunk 4; reviewed and tested: test/airports.test.js)
/**
 * Finds the shortest path between two nodes in a taxi graph using Dijkstra's algorithm.
 * @param {Object} taxi - The taxi graph with nodes and edges.
 * @param {string} fromId - The ID of the starting node.
 * @param {string} toId - The ID of the destination node.
 * @returns {Array|string|null} - The array of node IDs from fromId to toId, or null if no path exists.
 */
export function shortestPath(taxi, fromId, toId) {
    if (!taxi.nodes[fromId] || !taxi.nodes[toId]) return null;

    const distances = {};
    const previous = {};
    let queue = [];

    for (const nodeId in taxi.nodes) {
        distances[nodeId] = Infinity;
        previous[nodeId] = null;
        queue.push(nodeId);
    }

    distances[fromId] = 0;

    while (queue.length > 0) {
        const current = queue.reduce((minNode, node) => {
            return distances[node] < distances[minNode] ? node : minNode;
        });

        if (current === toId) break;

        queue = queue.filter(node => node !== current);

        for (const edge of taxi.edges) {
            const [nodeA, nodeB] = edge;
            const [x1, z1] = taxi.nodes[nodeA];
            const [x2, z2] = taxi.nodes[nodeB];
            const distance = Math.hypot(x2 - x1, z2 - z1);

            if (nodeA === current) {
                const neighbor = nodeB;
                const alt = distances[current] + distance;
                if (alt < distances[neighbor]) {
                    distances[neighbor] = alt;
                    previous[neighbor] = current;
                }
            } else if (nodeB === current) {
                const neighbor = nodeA;
                const alt = distances[current] + distance;
                if (alt < distances[neighbor]) {
                    distances[neighbor] = alt;
                    previous[neighbor] = current;
                }
            }
        }
    }

    if (distances[toId] === Infinity) return null;

    const path = [];
    let current = toId;
    while (current !== null) {
        path.unshift(current);
        current = previous[current];
    }

    return path;
}
