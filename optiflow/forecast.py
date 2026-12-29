"""Fixed-window model selection and untouched terminal test."""

from dataclasses import dataclass
import numpy as np
from sklearn.ensemble import GradientBoostingRegressor

H = 28
WINDOW = 168
FOLDS = 3
MODELS = (
    "Seasonal naive",
    "Moving average",
    "Exponential smoothing",
    "Gradient boosting",
)


def features(history, weekday):
    """One sample per SKU for the next date. History ends yesterday."""
    return np.column_stack(
        [
            history[-1],
            history[-7],
            history[-14],
            history[-28],
            history[-7:].mean(0),
            history[-28:].mean(0),
            history[-28::7].mean(0),
            history[-28:].std(0),
            np.full(history.shape[1], weekday),
        ]
    )


def predict(y, first_weekday, mask):
    seasonal = np.tile(y[-7:], (H // 7, 1))
    moving = np.tile(y[-28:].mean(0), (H, 1))
    level = y[0]
    for row in y[1:]:
        level = 0.25 * row + 0.75 * level
    x = np.stack([features(y[:t], (first_weekday + t) % 7) for t in range(28, len(y))])
    seen = mask[28:]
    if not seen.any():
        raise ValueError("Training window contains no observed labels.")
    model = GradientBoostingRegressor(
        random_state=42, n_estimators=60, max_depth=3, min_samples_leaf=8
    )
    model.fit(x[seen], y[28:][seen])
    series = np.vstack([y, np.zeros_like(seasonal)])
    for t in range(len(y), len(series)):
        series[t] = model.predict(features(series[:t], (first_weekday + t) % 7)).clip(0)
    return dict(zip(MODELS, [seasonal, moving, np.tile(level, (H, 1)), series[-H:]]))


def score(actual, forecast, mask):
    if not mask.any():
        raise ValueError("No observed demand to score in evaluation window.")
    error = (actual - forecast)[mask]
    volume = actual[mask].sum()
    return dict(
        mae=float(np.abs(error).mean()),
        rmse=float(np.sqrt(np.mean(error**2))),
        wape=float(100 * np.abs(error).sum() / volume) if volume else None,
        n=int(mask.sum()),
    )


@dataclass
class Forecast:
    selected: str
    scores: dict
    folds: list
    test: np.ndarray
    future: np.ndarray
    errors: np.ndarray


def evaluate(panel):
    y = panel.values.to_numpy()
    mask = panel.observed
    dates = panel.values.index
    start = len(y) - (FOLDS + 1) * H
    if start < WINDOW:
        raise ValueError(f"Need at least {WINDOW + (FOLDS + 1) * H} calendar days.")
    if y.shape[1] > 100:
        raise ValueError("Select at most 100 SKUs for one planning run.")

    def fit(t):
        return predict(
            y[t - WINDOW : t], dates[t - WINDOW].weekday(), mask[t - WINDOW : t]
        )

    folds = []
    forecasts = []
    for t in range(start, len(y) - H, H):
        pred = fit(t)
        forecasts.append(pred)
        folds.append(
            dict(
                train_start=str(dates[t - WINDOW].date()),
                train_end=str(dates[t - 1].date()),
                start=str(dates[t].date()),
                end=str(dates[t + H - 1].date()),
                scores={
                    m: score(y[t : t + H], pred[m], mask[t : t + H]) for m in MODELS
                },
            )
        )
    validation = {m: np.vstack([p[m] for p in forecasts]) for m in MODELS}
    scores = {
        m: {"validation": score(y[start:-H], validation[m], mask[start:-H])}
        for m in MODELS
    }
    best = min(MODELS, key=lambda m: scores[m]["validation"]["mae"])
    errors = np.where(mask[start:-H], y[start:-H] - validation[best], np.nan)
    if np.isnan(errors).all(0).any():
        raise ValueError("Each SKU needs observations in validation.")
    holdout = fit(len(y) - H)
    for m in MODELS:
        scores[m]["test"] = score(y[-H:], holdout[m], mask[-H:])
    return Forecast(best, scores, folds, holdout[best], fit(len(y))[best], errors)


def paths(point, errors, seed, n=128):
    """Bootstrap aligned validation days to retain cross-item shocks."""
    rng = np.random.default_rng(seed)
    sampled = errors[rng.integers(len(errors), size=(n, len(point)))].copy()
    for i in range(point.shape[1]):
        col = sampled[:, :, i]
        missing = np.isnan(col)
        if missing.any():
            col[missing] = rng.choice(
                errors[np.isfinite(errors[:, i]), i], missing.sum()
            )
    return (point + sampled).clip(0)
