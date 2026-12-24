"""Layers 1 to 3 for point anomalies. Every score uses only the present and the past."""
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

DAY = 1440  # minutes


def center_and_spread(values):
    """Return the median and the usual distance from it.

    The spread is MAD / 0.6745. When more than half of the values are (almost) equal, MAD is
    (almost) 0 and useless. Then we use the average distance x 1.2533 instead.
    """
    values = np.asarray(values, float)
    center = np.median(values)
    distance = np.abs(values - center)
    mad = np.median(distance)
    return center, (mad / 0.6745 if mad > 0.05 * distance.mean() else 1.2533 * distance.mean())


def layer1(value, fit):
    """Robust z-score: distance from the usual value of the fit part."""
    center, spread = center_and_spread(value[fit])
    return ((value - center) / spread).abs()


def same_time(value, days=7, around=5, day=DAY):
    """What we usually see at this time: the median of the last `days` days.

    Each earlier day gives the median of the minutes close to this time.
    `day` is the number of rows in one day (1440 when there is one row per minute).
    """
    smooth = value.rolling(2 * around + 1, center=True, min_periods=1).median()
    earlier = np.column_stack([smooth.shift(day * back).to_numpy() for back in range(1, days + 1)])
    enough = np.isfinite(earlier).sum(axis=1) >= 3
    expected = np.full(len(value), np.nan)
    expected[enough] = np.nanmedian(earlier[enough], axis=1)
    return pd.Series(expected, index=value.index)


def layer2(value, fit, **steps):
    """Difference from the same time on earlier days, measured in usual differences."""
    difference = value - same_time(value, **steps)
    center, spread = center_and_spread(difference[fit].dropna())
    return ((difference - center) / spread).abs()


def make_features(value, **steps):
    """Five simple facts about each minute."""
    before = value.shift(1)                                  # stop at the previous minute
    return pd.DataFrame({
        "value": value,
        "jump": value - before,
        "against last 10 minutes": value - before.rolling(10).median(),
        "against last hour": value - before.rolling(60).median(),
        "against same time": value - same_time(value, **steps),
    })


def fit_layer3(value, learn, seed=0):
    """Train an Isolation Forest on the minutes where `learn` is True."""
    features = make_features(value)[learn].dropna()
    return IsolationForest(n_estimators=200, max_samples=4096, random_state=seed, n_jobs=-1).fit(features.to_numpy())


def layer3(forest, value):
    """Isolation score, 0 to 1. Higher means easier to isolate, so more unusual."""
    features = make_features(value).dropna()
    score = -forest.score_samples(features.to_numpy())
    return pd.Series(score, index=features.index).reindex(value.index)
