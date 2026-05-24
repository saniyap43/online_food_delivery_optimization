const nodeCountInput = document.getElementById("nodeCount");
const startNodeSelect = document.getElementById("startNode");
const endNodeSelect = document.getElementById("endNode");
const matrixWrap = document.getElementById("matrixWrap");
const graphForm = document.getElementById("graphForm");
const formNote = document.getElementById("formNote");
const graphSvg = document.getElementById("graphSvg");
const networkSize = document.getElementById("networkSize");
const comparisonBody = document.getElementById("comparisonBody");
const comparisonInsight = document.getElementById("comparisonInsight");
const animateDijkstraBtn = document.getElementById("animateDijkstraBtn");
const animateGreedyBtn = document.getElementById("animateGreedyBtn");

const sampleMatrix = [
  [0, 2, 3, 0, 0, 0],
  [2, 0, 0, 2, 0, 0],
  [3, 0, 0, 0, 2, 0],
  [0, 2, 0, 0, 0, 8],
  [0, 0, 2, 0, 0, 2],
  [0, 0, 0, 8, 2, 0]
];

let lastGraph = null;
let lastDijkstra = null;
let lastGreedy = null;
let animationTimer = null;

function nodeName(index) {
  return String.fromCharCode(65 + index);
}

function createNodeOptions(count) {
  const options = Array.from({ length: count }, (_, index) => {
    const name = nodeName(index);
    return `<option value="${index}">${name}</option>`;
  }).join("");

  startNodeSelect.innerHTML = options;
  endNodeSelect.innerHTML = options;
  startNodeSelect.value = "0";
  endNodeSelect.value = String(Math.min(count - 1, 4));
  networkSize.textContent = `${count} nodes`;
}

function createDistanceMatrix(count) {
  const headers = Array.from({ length: count }, (_, index) => `<th>${nodeName(index)}</th>`).join("");
  const rows = Array.from({ length: count }, (_, row) => {
    const cells = Array.from({ length: count }, (_, col) => {
      if (row === col) {
        return `<td class="same-node">0</td>`;
      }

      return `
        <td>
          <input
            type="number"
            min="0"
            step="1"
            aria-label="Distance ${nodeName(row)} to ${nodeName(col)}"
            data-row="${row}"
            data-col="${col}">
        </td>
      `;
    }).join("");

    return `<tr><th>${nodeName(row)}</th>${cells}</tr>`;
  }).join("");

  matrixWrap.innerHTML = `
    <table class="distance-matrix">
      <thead><tr><th>From / To</th>${headers}</tr></thead>
      <tbody>${rows}</tbody>
    </table>
  `;

  matrixWrap.querySelectorAll("input").forEach((input) => {
    input.addEventListener("input", syncMirroredDistance);
  });
}

function syncMirroredDistance(event) {
  const input = event.target;
  const row = input.dataset.row;
  const col = input.dataset.col;
  const mirror = matrixWrap.querySelector(`input[data-row="${col}"][data-col="${row}"]`);

  if (mirror && mirror.value !== input.value) {
    mirror.value = input.value;
  }
}

function fillSampleData() {
  nodeCountInput.value = String(sampleMatrix.length);
  createNodeOptions(sampleMatrix.length);
  createDistanceMatrix(sampleMatrix.length);

  sampleMatrix.forEach((row, rowIndex) => {
    row.forEach((distance, colIndex) => {
      if (rowIndex !== colIndex && distance > 0) {
        const input = matrixWrap.querySelector(`input[data-row="${rowIndex}"][data-col="${colIndex}"]`);
        input.value = String(distance);
      }
    });
  });

  startNodeSelect.value = "0";
  endNodeSelect.value = "5";
  formNote.textContent = "Sample delivery network loaded. Run the algorithms to compare routes.";
  runSimulation();
}

function resetApp() {
  nodeCountInput.value = "5";
  createNodeOptions(5);
  createDistanceMatrix(5);
  formNote.textContent = "";
  lastGraph = null;
  lastDijkstra = null;
  lastGreedy = null;
  clearAnimation();
  updateResultCards(null, null);
  drawGraph(createEmptyGraph(5), 0, 4);
  animateDijkstraBtn.disabled = true;
  animateGreedyBtn.disabled = true;
}

function createEmptyGraph(count) {
  return Array.from({ length: count }, () => Array(count).fill(0));
}

function readGraphFromMatrix() {
  const count = Number(nodeCountInput.value);
  const graph = createEmptyGraph(count);

  matrixWrap.querySelectorAll("input").forEach((input) => {
    const row = Number(input.dataset.row);
    const col = Number(input.dataset.col);
    const value = Number(input.value);

    if (Number.isFinite(value) && value > 0) {
      graph[row][col] = value;
    }
  });

  return graph;
}

function getGraphEdges(graph) {
  const edges = [];

  graph.forEach((row, from) => {
    row.forEach((distance, to) => {
      if (to > from && distance > 0) {
        edges.push({ from, to, distance });
      }
    });
  });

  return edges;
}

function getNodePositions(count) {
  const centerX = 450;
  const centerY = 260;
  const radius = count <= 4 ? 145 : 190;

  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
    return {
      x: centerX + radius * Math.cos(angle),
      y: centerY + radius * Math.sin(angle)
    };
  });
}

function makePathKey(from, to) {
  return [Math.min(from, to), Math.max(from, to)].join("-");
}

function getPathKeys(path) {
  const keys = new Set();

  for (let i = 0; i < path.length - 1; i += 1) {
    keys.add(makePathKey(path[i], path[i + 1]));
  }

  return keys;
}

function formatPath(path) {
  if (!path || path.length === 0) {
    return "No route found";
  }

  return path.map(nodeName).join(" -> ");
}

// Dijkstra's algorithm repeatedly picks the unvisited node with the smallest
// known distance, then relaxes its outgoing edges to improve neighboring costs.
function runDijkstra(graph, start, end) {
  const count = graph.length;
  const distances = Array(count).fill(Infinity);
  const previous = Array(count).fill(null);
  const visited = Array(count).fill(false);
  const steps = [];
  const startedAt = performance.now();

  distances[start] = 0;

  for (let round = 0; round < count; round += 1) {
    const current = findNearestUnvisited(distances, visited);

    if (current === null) {
      break;
    }

    visited[current] = true;
    steps.push(`Visit ${nodeName(current)} with current best distance ${distances[current]}.`);

    if (current === end) {
      break;
    }

    graph[current].forEach((weight, neighbor) => {
      if (weight <= 0 || visited[neighbor]) {
        return;
      }

      const candidateDistance = distances[current] + weight;
      if (candidateDistance < distances[neighbor]) {
        distances[neighbor] = candidateDistance;
        previous[neighbor] = current;
        steps.push(`Update ${nodeName(neighbor)} through ${nodeName(current)} to ${candidateDistance}.`);
      }
    });
  }

  const path = reconstructPath(previous, start, end);

  return {
    distance: distances[end],
    path,
    steps,
    time: performance.now() - startedAt
  };
}

function findNearestUnvisited(distances, visited) {
  let bestNode = null;
  let bestDistance = Infinity;

  distances.forEach((distance, index) => {
    if (!visited[index] && distance < bestDistance) {
      bestDistance = distance;
      bestNode = index;
    }
  });

  return bestNode;
}

function reconstructPath(previous, start, end) {
  const path = [];
  let current = end;

  while (current !== null) {
    path.unshift(current);
    if (current === start) {
      return path;
    }
    current = previous[current];
  }

  return [];
}

// Greedy nearest-neighbor chooses the closest unvisited connected location at
// each step. It is quick and intuitive, but local choices can miss a better route.
function runGreedy(graph, start, end) {
  const visited = Array(graph.length).fill(false);
  const path = [start];
  const steps = [`Start at restaurant ${nodeName(start)}.`];
  let current = start;
  let totalDistance = 0;
  const startedAt = performance.now();

  visited[current] = true;

  while (current !== end) {
    let nearestNode = null;
    let nearestDistance = Infinity;

    graph[current].forEach((distance, neighbor) => {
      if (distance > 0 && !visited[neighbor] && distance < nearestDistance) {
        nearestDistance = distance;
        nearestNode = neighbor;
      }
    });

    if (nearestNode === null) {
      steps.push(`No unvisited connected location remains from ${nodeName(current)}.`);
      return {
        distance: Infinity,
        path: [],
        steps,
        time: performance.now() - startedAt
      };
    }

    totalDistance += nearestDistance;
    steps.push(`Move from ${nodeName(current)} to nearest location ${nodeName(nearestNode)} (${nearestDistance}).`);
    current = nearestNode;
    visited[current] = true;
    path.push(current);
  }

  return {
    distance: totalDistance,
    path,
    steps,
    time: performance.now() - startedAt
  };
}

function runSimulation() {
  const graph = readGraphFromMatrix();
  const start = Number(startNodeSelect.value);
  const end = Number(endNodeSelect.value);

  if (start === end) {
    formNote.textContent = "Choose different restaurant and destination locations.";
    return;
  }

  if (getGraphEdges(graph).length === 0) {
    formNote.textContent = "Add at least one road distance before running the algorithms.";
    return;
  }

  lastGraph = graph;
  lastDijkstra = runDijkstra(graph, start, end);
  lastGreedy = runGreedy(graph, start, end);

  updateResultCards(lastDijkstra, lastGreedy);
  drawGraph(graph, start, end, lastDijkstra.path, lastGreedy.path);
  animateDijkstraBtn.disabled = lastDijkstra.path.length < 2;
  animateGreedyBtn.disabled = lastGreedy.path.length < 2;
  formNote.textContent = "Simulation complete. Results and route highlights are updated.";
}

function displayDistance(value) {
  return Number.isFinite(value) ? `${value} km` : "No route";
}

function simulatedTime(result, graphSize, mode) {
  if (!result || !Number.isFinite(result.distance)) {
    return "No delivery";
  }

  const base = mode === "dijkstra" ? graphSize * graphSize * 0.42 : result.path.length * 0.55;
  return `${Math.max(1, base).toFixed(2)} ms simulated`;
}

function updateResultCards(dijkstra, greedy) {
  document.getElementById("dijkstraDistance").textContent = dijkstra ? displayDistance(dijkstra.distance) : "--";
  document.getElementById("greedyDistance").textContent = greedy ? displayDistance(greedy.distance) : "--";
  document.getElementById("dijkstraPath").textContent = dijkstra ? formatPath(dijkstra.path) : "Run the simulation to view the optimal path.";
  document.getElementById("greedyPath").textContent = greedy ? formatPath(greedy.path) : "Run the simulation to view the greedy path.";
  renderSteps("dijkstraSteps", dijkstra?.steps || []);
  renderSteps("greedySteps", greedy?.steps || []);

  if (!dijkstra || !greedy) {
    comparisonBody.innerHTML = `
      <tr><td>Accuracy</td><td>Optimal when all distances are non-negative</td><td>Fast local choice, not always optimal</td></tr>
      <tr><td>Time taken</td><td>--</td><td>--</td></tr>
      <tr><td>Path efficiency</td><td>--</td><td>--</td></tr>
    `;
    comparisonInsight.textContent = "Sample data is ready if you want to see the algorithms in action instantly.";
    return;
  }

  const graphSize = Number(nodeCountInput.value);
  const gap = greedy.distance - dijkstra.distance;
  const efficiency = Number.isFinite(gap)
    ? gap === 0
      ? "Same route cost"
      : `${gap} km longer than optimal`
    : "Failed to reach destination";

  comparisonBody.innerHTML = `
    <tr>
      <td>Accuracy</td>
      <td>Optimal shortest path for this graph</td>
      <td>${gap === 0 ? "Matched the optimal result" : "May be locally efficient but not globally optimal"}</td>
    </tr>
    <tr>
      <td>Time taken</td>
      <td>${simulatedTime(dijkstra, graphSize, "dijkstra")}</td>
      <td>${simulatedTime(greedy, graphSize, "greedy")}</td>
    </tr>
    <tr>
      <td>Path efficiency</td>
      <td>${displayDistance(dijkstra.distance)} via ${formatPath(dijkstra.path)}</td>
      <td>${displayDistance(greedy.distance)} via ${formatPath(greedy.path)} (${efficiency})</td>
    </tr>
  `;

  if (!Number.isFinite(greedy.distance)) {
    comparisonInsight.textContent = "Greedy got stuck because its nearest choices left no unvisited route to the customer.";
  } else if (gap === 0) {
    comparisonInsight.textContent = "Both algorithms found the same delivery cost on this network.";
  } else {
    comparisonInsight.textContent = `Dijkstra saves ${gap} km compared with the greedy route for this delivery.`;
  }
}

function renderSteps(elementId, steps) {
  const list = document.getElementById(elementId);
  list.innerHTML = steps.map((step) => `<li>${step}</li>`).join("");
}

function drawGraph(graph, start, end, dijkstraPath = [], greedyPath = [], activePath = []) {
  const positions = getNodePositions(graph.length);
  const dijkstraKeys = getPathKeys(dijkstraPath);
  const greedyKeys = getPathKeys(greedyPath);
  const activeKeys = getPathKeys(activePath);
  const activeNodes = new Set(activePath);

  const edgeMarkup = getGraphEdges(graph).map(({ from, to, distance }) => {
    const fromPoint = positions[from];
    const toPoint = positions[to];
    const key = makePathKey(from, to);
    const classes = ["graph-edge"];

    if (dijkstraKeys.has(key)) classes.push("dijkstra-edge");
    if (greedyKeys.has(key)) classes.push("greedy-edge");
    if (activeKeys.has(key)) classes.push("active-edge");

    const labelX = (fromPoint.x + toPoint.x) / 2;
    const labelY = (fromPoint.y + toPoint.y) / 2;

    return `
      <line class="${classes.join(" ")}" x1="${fromPoint.x}" y1="${fromPoint.y}" x2="${toPoint.x}" y2="${toPoint.y}"></line>
      <text class="edge-label" x="${labelX}" y="${labelY - 8}">${distance}</text>
    `;
  }).join("");

  const nodeMarkup = positions.map((point, index) => {
    const classes = ["graph-node"];
    if (index === start) classes.push("restaurant");
    if (index === end) classes.push("customer");
    if (activeNodes.has(index)) classes.push("active-node");

    return `
      <g class="${classes.join(" ")}" transform="translate(${point.x}, ${point.y})">
        <circle r="28"></circle>
        <text>${nodeName(index)}</text>
      </g>
    `;
  }).join("");

  graphSvg.innerHTML = `${edgeMarkup}${nodeMarkup}`;
}

function animatePath(path) {
  if (!lastGraph || path.length < 2) {
    return;
  }

  clearAnimation();
  const start = Number(startNodeSelect.value);
  const end = Number(endNodeSelect.value);
  let index = 1;

  drawGraph(lastGraph, start, end, lastDijkstra.path, lastGreedy.path, path.slice(0, index));

  animationTimer = window.setInterval(() => {
    index += 1;
    drawGraph(lastGraph, start, end, lastDijkstra.path, lastGreedy.path, path.slice(0, index));

    if (index >= path.length) {
      clearAnimation();
    }
  }, 650);
}

function clearAnimation() {
  if (animationTimer) {
    window.clearInterval(animationTimer);
    animationTimer = null;
  }
}

function regenerateMatrix() {
  const count = Math.max(2, Math.min(10, Number(nodeCountInput.value) || 5));
  nodeCountInput.value = String(count);
  createNodeOptions(count);
  createDistanceMatrix(count);
  drawGraph(createEmptyGraph(count), 0, Math.min(count - 1, 4));
  formNote.textContent = "Matrix generated. Add road distances or use sample data.";
}

document.getElementById("generateBtn").addEventListener("click", regenerateMatrix);
document.getElementById("sampleBtn").addEventListener("click", fillSampleData);
document.getElementById("heroSampleBtn").addEventListener("click", fillSampleData);
document.getElementById("resetBtn").addEventListener("click", resetApp);
animateDijkstraBtn.addEventListener("click", () => animatePath(lastDijkstra.path));
animateGreedyBtn.addEventListener("click", () => animatePath(lastGreedy.path));

graphForm.addEventListener("submit", (event) => {
  event.preventDefault();
  runSimulation();
  document.getElementById("results").scrollIntoView({ behavior: "smooth" });
});

createNodeOptions(5);
createDistanceMatrix(5);
drawGraph(createEmptyGraph(5), 0, 4);
