---
title: Gradient Descent
description: Follow the slope, one step at a time.
series: optimization
order: 1
tags:
  - gradient descent
thumbnail: media/thumbs/series-01-gradient-descent.svg
---

Gradient descent is the simplest optimizer. At every point on the loss
surface, compute which direction is downhill and step that way.

:::figure{id=gradient-field}
The downhill direction at every point on a synthetic loss surface.
:::

The :term[step size]{to=flow-diagram.update} controls how aggressive
each move is. Too small :inline-viz{kind=mini-spark value=0.1} and
convergence is slow; too large :inline-viz{kind=mini-spark value=0.95}
and you overshoot.

:::figure{id=flow-diagram}
One iteration as a small data flow: parameters in, loss and gradient
computed, parameters updated. Repeat.
:::

In practice the loop runs inside a job that reads batches, is paced by a
schedule, and saves its progress:

:::figure{id=training-system}
### What the loop runs inside
Each icon is a kind of thing: a database, a service, a schedule, a store,
a person. Link colour says what travels (green for data, orange for
control), and the mark in each label says which way. The badge counts
four trainer replicas.
:::
