"""SEA-Net: a small network that classifies a window AND scores every moment in it.

Paper: https://arxiv.org/abs/2610.17939 (Ubaid Ur Rehman and Tanmoy Mondal).
The pooling design builds on MILLET, https://github.com/JAEarly/MILTimeSeriesClassification
(Copyright Amazon.com, Inc. or its affiliates, Apache License 2.0).

Shapes used below: B = windows in a batch, C = classes, D = features, T = time steps.
"""
import math

import torch
from torch import nn


class MultiScaleBlock(nn.Module):
    """Looks at the signal with short, medium and long filters at the same time."""

    def __init__(self, d: int, dilation: int, dropout: float, kernels: tuple[int, ...], ratio: int):
        super().__init__()
        narrow = max(1, d // ratio)
        self.units = nn.ModuleList()
        for _ in range(2):
            self.units.append(nn.ModuleDict({
                # One filter per feature (groups=d). The padding keeps the length T the same.
                "branches": nn.ModuleList(
                    nn.Conv1d(d, d, k, padding=(k - 1) * dilation // 2, dilation=dilation, groups=d)
                    for k in kernels
                ),
                # Mix the features through a narrow middle: far fewer weights than d -> d.
                "reduce": nn.Conv1d(d, narrow, kernel_size=1),
                "expand": nn.Conv1d(narrow, d, kernel_size=1),
                "bn": nn.BatchNorm1d(d),
            }))
        self.act = nn.ReLU()
        self.drop = nn.Dropout(dropout)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        y = x
        for unit in self.units:
            y = sum(branch(y) for branch in unit["branches"])
            y = unit["expand"](unit["reduce"](y))
            y = self.drop(self.act(unit["bn"](y)))
        return self.act(x + y)  # shortcut: keep the input and add what was learned


class Encoder(nn.Module):
    """Turns a signal (B, channels, T) into features for every moment (B, D, T)."""

    def __init__(self, n_in: int, d: int, n_blocks: int, dropout: float,
                 max_dilation: int, kernels: tuple[int, ...], ratio: int):
        super().__init__()
        self.stem = nn.Conv1d(n_in, d, kernel_size=7, padding=3)
        self.blocks = nn.Sequential(*[
            MultiScaleBlock(d, min(2 ** i, max_dilation), dropout, kernels, ratio)
            for i in range(n_blocks)
        ])

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.blocks(self.stem(x))


def position_table(length: int, d: int) -> torch.Tensor:
    """Sine and cosine waves that tell the model where in the window each moment is."""
    position = torch.arange(length).unsqueeze(1)
    speed = torch.exp(torch.arange(0, d, 2) * (-math.log(10000.0) / d))
    table = torch.zeros(1, length, d)
    table[0, :, 0::2] = torch.sin(position * speed)
    table[0, :, 1::2] = torch.cos(position * speed)
    return table


class TopKPooling(nn.Module):
    """Window score = average of the highest moment scores.

    Example: moment scores [0.1, 0.2, 2.0, 3.0, 0.1] with the top 2 give (2.0 + 3.0) / 2 = 2.5.
    """

    def __init__(self, d: int, n_classes: int, d_attn: int, dropout: float, top_frac: float, max_len: int):
        super().__init__()
        self.register_buffer("positions", position_table(max_len, d), persistent=False)
        self.dropout = nn.Dropout(dropout)
        self.attention_head = nn.Sequential(
            nn.Linear(d, d_attn), nn.Tanh(), nn.Linear(d_attn, n_classes), nn.Sigmoid(),
        )
        self.instance_classifier = nn.Linear(d, n_classes)
        self.top_frac = top_frac

    def forward(self, features: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
        x = features.transpose(1, 2)                                      # (B, T, D)
        x = self.dropout(x + self.positions[:, : x.shape[1]])
        moments = self.attention_head(x) * self.instance_classifier(x)    # (B, T, C)
        k = max(1, math.ceil(self.top_frac * moments.shape[1]))
        window = torch.topk(moments, k=k, dim=1).values.mean(dim=1)       # (B, C)
        return window, moments.transpose(1, 2)


class SEANet(nn.Module):
    """Returns (window scores (B, C), moment scores (B, C, T))."""

    def __init__(self, n_classes: int = 2, n_in: int = 1, d: int = 64, n_blocks: int = 4,
                 dropout: float = 0.2, max_dilation: int = 16, kernels: tuple[int, ...] = (5, 11, 23),
                 ratio: int = 4, d_attn: int = 8, top_frac: float = 0.1, max_len: int = 5000):
        super().__init__()
        self.feature_extractor = Encoder(n_in, d, n_blocks, dropout, max_dilation, kernels, ratio)
        self.pool = TopKPooling(d, n_classes, d_attn, dropout, top_frac, max_len)

    def forward(self, x: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
        return self.pool(self.feature_extractor(x))
