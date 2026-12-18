// Universal sample notebook for instant 1-click preview
export const SAMPLE_NOTEBOOK_JSON = {
  nbformat: 4,
  nbformat_minor: 5,
  metadata: {
    kernelspec: { display_name: "Python 3", language: "python", name: "python3" },
  },
  cells: [
    {
      cell_type: "markdown",
      source: [
        "# Data Analysis & Visualization Report\n",
        "A quick exploratory summary demonstrating **code cells**, **stdout tables**, and **embedded plots**."
      ],
    },
    {
      cell_type: "code",
      execution_count: 1,
      source: ["!pip install -q pandas matplotlib numpy\n", "print('Environment ready!')"],
      outputs: [{ output_type: "stream", name: "stdout", text: ["Environment ready!\n"] }],
    },
    {
      cell_type: "code",
      execution_count: 2,
      source: [
        "import numpy as np\n",
        "scores = np.array([78, 85, 91, 67, 88, 94, 73, 82])\n",
        "print(f'Count: {len(scores)} | Mean: {scores.mean():.2f} | Std: {scores.std():.2f}')"
      ],
      outputs: [
        {
          output_type: "stream",
          name: "stdout",
          text: ["Count: 8 | Mean: 82.25 | Std: 8.53\n"],
        },
        {
          output_type: "stream",
          name: "stderr",
          text: ["FutureWarning: sample stderr warning hidden when filter is enabled.\n"],
        },
      ],
    },
    {
      cell_type: "code",
      execution_count: 3,
      source: [
        "# Visualize distribution\n",
        "print('Plot generated: Score Distribution (8 samples)')"
      ],
      outputs: [
        {
          output_type: "stream",
          name: "stdout",
          text: ["Plot generated: Score Distribution (8 samples)\n"],
        },
      ],
    },
  ],
};
