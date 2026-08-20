"""
DataLens v2 — Enhanced Dataset Quality Scoring API
"""

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import pandas as pd
import numpy as np
from io import StringIO
from typing import Optional
import math
import json

# ── Custom numpy-safe JSON encoder ────────────────────────────────────────────
class NumpyEncoder(json.JSONEncoder):
    def default(self, obj):
        if isinstance(obj, np.bool_):
            return bool(obj)
        if isinstance(obj, np.integer):
            return int(obj)
        if isinstance(obj, np.floating):
            f = float(obj)
            return None if (math.isnan(f) or math.isinf(f)) else f
        if isinstance(obj, np.ndarray):
            return obj.tolist()
        if isinstance(obj, float) and (math.isnan(obj) or math.isinf(obj)):
            return None
        return super().default(obj)

from starlette.responses import Response

def numpy_safe_response(data):
    encoded = json.dumps(data, cls=NumpyEncoder, allow_nan=False).encode("utf-8")
    return Response(content=encoded, media_type="application/json")


app = FastAPI(title="DataLens API", version="2.0.0")

import os

# Get allowed origins from environment variable, default to allow all
allowed_origins = os.getenv("ALLOWED_ORIGINS", "*").split(",") if os.getenv("ALLOWED_ORIGINS") else ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://data-7bc2l3d2y-mithun-glitchys-projects.vercel.app"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─────────────────────────────────────────────────────────────────────────────
# UTILITIES
# ─────────────────────────────────────────────────────────────────────────────

def safe_float(v):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return None
    try:
        f = float(v)
        return None if math.isnan(f) or math.isinf(f) else round(f, 4)
    except Exception:
        return None

def infer_target(df: pd.DataFrame) -> Optional[str]:
    lower_cols = {c.lower(): c for c in df.columns}
    for hint in ["target", "label", "class", "y", "output", "survived", "churn", "fraud"]:
        if hint in lower_cols:
            return lower_cols[hint]
    return df.columns[-1] if len(df.columns) > 0 else None


# ─────────────────────────────────────────────────────────────────────────────
# 1. QUALITY SCORE
# ─────────────────────────────────────────────────────────────────────────────

def compute_quality_score(df: pd.DataFrame) -> dict:
    total_cells = df.shape[0] * df.shape[1]
    missing_cells = int(df.isnull().sum().sum())
    missing_rate = missing_cells / total_cells if total_cells > 0 else 0

    duplicate_rows = int(df.duplicated().sum())
    duplicate_rate = duplicate_rows / len(df) if len(df) > 0 else 0

    inconsistent_cols = 0
    for col in df.columns:
        if df[col].dtype == object:
            sample = df[col].dropna()
            if len(sample) == 0:
                continue
            try:
                numeric_count = pd.to_numeric(sample, errors="coerce").notna().sum()
                ratio = numeric_count / len(sample)
                if 0.05 < ratio < 0.95:
                    inconsistent_cols += 1
            except Exception:
                pass

    type_inconsistency_rate = inconsistent_cols / df.shape[1] if df.shape[1] > 0 else 0

    missing_score   = max(0.0, 1.0 - missing_rate * 2)
    duplicate_score = max(0.0, 1.0 - duplicate_rate * 3)
    type_score      = max(0.0, 1.0 - type_inconsistency_rate)

    overall = (0.40 * missing_score + 0.30 * duplicate_score + 0.30 * type_score) * 100

    missing_per_col = []
    for col in df.columns:
        cnt = int(df[col].isnull().sum())
        pct = round(cnt / len(df) * 100, 2) if len(df) > 0 else 0
        missing_per_col.append({"column": col, "missing_count": cnt, "missing_pct": pct})

    return {
        "overall_score": round(overall, 1),
        "missing_cells": missing_cells,
        "missing_rate_pct": round(missing_rate * 100, 2),
        "duplicate_rows": duplicate_rows,
        "duplicate_rate_pct": round(duplicate_rate * 100, 2),
        "inconsistent_columns": inconsistent_cols,
        "type_inconsistency_rate_pct": round(type_inconsistency_rate * 100, 2),
        "missing_per_column": missing_per_col,
        "component_scores": {
            "missing":          round(missing_score * 100, 1),
            "duplicates":       round(duplicate_score * 100, 1),
            "type_consistency": round(type_score * 100, 1),
        },
    }


# ─────────────────────────────────────────────────────────────────────────────
# 2. PER-COLUMN STATISTICS
# ─────────────────────────────────────────────────────────────────────────────

def compute_column_stats(df: pd.DataFrame) -> list:
    stats = []
    for col in df.columns:
        series = df[col]
        n_total = len(series)
        n_missing = int(series.isnull().sum())
        n_valid = n_total - n_missing
        completeness = round(n_valid / n_total * 100, 2) if n_total > 0 else 0
        n_unique = int(series.nunique(dropna=True))
        cardinality_pct = round(n_unique / n_valid * 100, 2) if n_valid > 0 else 0

        dtype_str = str(series.dtype)
        is_numeric = pd.api.types.is_numeric_dtype(series)
        is_datetime = pd.api.types.is_datetime64_any_dtype(series)

        col_info = {
            "column": col,
            "dtype": dtype_str,
            "is_numeric": bool(is_numeric),
            "is_datetime": bool(is_datetime),
            "n_total": n_total,
            "n_missing": n_missing,
            "n_valid": n_valid,
            "completeness_pct": completeness,
            "n_unique": n_unique,
            "cardinality_pct": cardinality_pct,
            "mean": None, "median": None, "std": None,
            "min": None, "max": None, "q1": None, "q3": None,
            "skewness": None, "kurtosis": None,
            "n_outliers": 0, "outlier_pct": 0.0,
            "top_values": [],
            "zero_count": 0, "negative_count": 0,
        }

        if is_numeric:
            s = series.dropna()
            if len(s) > 0:
                col_info["mean"]   = safe_float(s.mean())
                col_info["median"] = safe_float(s.median())
                col_info["std"]    = safe_float(s.std())
                col_info["min"]    = safe_float(s.min())
                col_info["max"]    = safe_float(s.max())
                col_info["q1"]     = safe_float(s.quantile(0.25))
                col_info["q3"]     = safe_float(s.quantile(0.75))
                col_info["zero_count"]     = int((s == 0).sum())
                col_info["negative_count"] = int((s < 0).sum())

                if len(s) >= 4:
                    try:
                        col_info["skewness"] = safe_float(s.skew())
                    except Exception:
                        pass
                    try:
                        col_info["kurtosis"] = safe_float(s.kurtosis())
                    except Exception:
                        pass

                    q1 = s.quantile(0.25)
                    q3 = s.quantile(0.75)
                    iqr = q3 - q1
                    lower = q1 - 1.5 * iqr
                    upper = q3 + 1.5 * iqr
                    n_out = int(((s < lower) | (s > upper)).sum())
                    col_info["n_outliers"]  = n_out
                    col_info["outlier_pct"] = round(n_out / len(s) * 100, 2)
        else:
            s = series.dropna().astype(str)
            vc = s.value_counts().head(5)
            col_info["top_values"] = [
                {"value": str(k), "count": int(v), "pct": round(v / n_valid * 100, 2)}
                for k, v in vc.items()
            ]

        stats.append(col_info)
    return stats


# ─────────────────────────────────────────────────────────────────────────────
# 3. CORRELATION MATRIX
# ─────────────────────────────────────────────────────────────────────────────

def compute_correlation_matrix(df: pd.DataFrame) -> dict:
    numeric_df = df.select_dtypes(include=[np.number])
    if numeric_df.shape[1] < 2:
        return {"columns": [], "matrix": [], "strong_pairs": []}

    # Cap at 20 columns for display
    if numeric_df.shape[1] > 20:
        numeric_df = numeric_df.iloc[:, :20]

    corr = numeric_df.corr(method="pearson")
    columns = list(corr.columns)

    matrix = []
    for i, row_col in enumerate(columns):
        for j, col_col in enumerate(columns):
            val = corr.iloc[i, j]
            matrix.append({
                "row": row_col,
                "col": col_col,
                "value": safe_float(val),
            })

    # Find strong pairs (|r| > 0.7, excluding self)
    strong_pairs = []
    for i in range(len(columns)):
        for j in range(i + 1, len(columns)):
            val = corr.iloc[i, j]
            if not math.isnan(val) and abs(val) > 0.7:
                strong_pairs.append({
                    "feature_a": columns[i],
                    "feature_b": columns[j],
                    "correlation": safe_float(val),
                    "strength": "very strong" if abs(val) > 0.9 else "strong",
                    "direction": "positive" if val > 0 else "negative",
                })

    strong_pairs.sort(key=lambda x: abs(x["correlation"] or 0), reverse=True)

    return {"columns": columns, "matrix": matrix, "strong_pairs": strong_pairs}


# ─────────────────────────────────────────────────────────────────────────────
# 4. LEAKAGE RISK
# ─────────────────────────────────────────────────────────────────────────────

def detect_leakage(df: pd.DataFrame, target_col: Optional[str]) -> dict:
    if target_col is None or target_col not in df.columns:
        return {"status": "skipped", "reason": "No target column identified.",
                "leaky_features": [], "risk_level": "unknown"}

    numeric_df = df.select_dtypes(include=[np.number])
    if target_col not in numeric_df.columns:
        return {"status": "skipped", "reason": f"Target '{target_col}' is not numeric.",
                "leaky_features": [], "risk_level": "unknown"}

    leaky = []
    THRESHOLD = 0.90
    for col in numeric_df.columns:
        if col == target_col:
            continue
        valid = numeric_df[[col, target_col]].dropna()
        if len(valid) < 10:
            continue
        corr = valid[col].corr(valid[target_col])
        if not math.isnan(corr) and abs(corr) >= THRESHOLD:
            leaky.append({"feature": col, "correlation": safe_float(corr)})

    return {
        "status": "ok",
        "threshold": THRESHOLD,
        "leaky_features": leaky,
        "risk_level": "high" if leaky else "low",
    }


# ─────────────────────────────────────────────────────────────────────────────
# 5. CLASS IMBALANCE
# ─────────────────────────────────────────────────────────────────────────────

def detect_imbalance(df: pd.DataFrame, target_col: Optional[str]) -> dict:
    if target_col is None or target_col not in df.columns:
        return {"status": "skipped", "reason": "No target column identified.",
                "is_imbalanced": False, "risk_level": "unknown", "class_distribution": []}

    target = df[target_col].dropna()
    n_unique = target.nunique()

    if n_unique > 20:
        return {"status": "skipped", "reason": f"Target has {n_unique} unique values — likely regression.",
                "is_imbalanced": False, "risk_level": "unknown", "class_distribution": []}

    counts = target.value_counts()
    total = counts.sum()
    distribution = [
        {"class": str(k), "count": int(v), "pct": round(v / total * 100, 2)}
        for k, v in counts.items()
    ]

    minority_pct = counts.min() / total * 100
    THRESHOLD = 15.0
    is_imbalanced = minority_pct < THRESHOLD
    risk_level = "high" if minority_pct < 5 else ("medium" if is_imbalanced else "low")

    return {
        "status": "ok",
        "threshold_pct": THRESHOLD,
        "minority_class_pct": round(minority_pct, 2),
        "majority_class_pct": round(counts.max() / total * 100, 2),
        "is_imbalanced": is_imbalanced,
        "risk_level": risk_level,
        "class_distribution": distribution,
        "n_classes": int(n_unique),
    }


# ─────────────────────────────────────────────────────────────────────────────
# 6. NOISE / OUTLIERS
# ─────────────────────────────────────────────────────────────────────────────

def detect_noise(df: pd.DataFrame) -> dict:
    numeric_df = df.select_dtypes(include=[np.number])
    column_stats = []
    total_outliers = 0
    total_numeric_cells = 0

    for col in numeric_df.columns:
        series = numeric_df[col].dropna()
        if len(series) < 4:
            continue
        q1 = series.quantile(0.25)
        q3 = series.quantile(0.75)
        iqr = q3 - q1
        lower = q1 - 1.5 * iqr
        upper = q3 + 1.5 * iqr
        n_out = int(((series < lower) | (series > upper)).sum())
        total_outliers += n_out
        total_numeric_cells += len(series)
        column_stats.append({
            "column": col,
            "outlier_count": n_out,
            "outlier_pct": round(n_out / len(series) * 100, 2),
            "q1": safe_float(q1), "q3": safe_float(q3),
            "iqr": safe_float(iqr),
            "lower_fence": safe_float(lower),
            "upper_fence": safe_float(upper),
        })

    overall_pct = round(total_outliers / total_numeric_cells * 100, 2) if total_numeric_cells > 0 else 0
    THRESHOLD = 5.0
    risk_level = "high" if overall_pct > 10 else ("medium" if overall_pct > THRESHOLD else "low")

    return {
        "total_outliers": total_outliers,
        "overall_outlier_pct": overall_pct,
        "risk_level": risk_level,
        "threshold_pct": THRESHOLD,
        "column_stats": sorted(column_stats, key=lambda x: x["outlier_pct"], reverse=True),
    }


# ─────────────────────────────────────────────────────────────────────────────
# 7. DATA TYPE BREAKDOWN
# ─────────────────────────────────────────────────────────────────────────────

def compute_dtype_breakdown(df: pd.DataFrame) -> dict:
    numeric_cols   = list(df.select_dtypes(include=[np.number]).columns)
    categorical_cols = list(df.select_dtypes(include=["object", "category"]).columns)
    datetime_cols  = list(df.select_dtypes(include=["datetime64"]).columns)
    bool_cols      = list(df.select_dtypes(include=["bool"]).columns)
    other_cols     = [c for c in df.columns if c not in numeric_cols + categorical_cols + datetime_cols + bool_cols]

    return {
        "numeric":     {"count": len(numeric_cols),     "columns": numeric_cols},
        "categorical": {"count": len(categorical_cols), "columns": categorical_cols},
        "datetime":    {"count": len(datetime_cols),    "columns": datetime_cols},
        "boolean":     {"count": len(bool_cols),        "columns": bool_cols},
        "other":       {"count": len(other_cols),       "columns": other_cols},
        "chart_data": [
            {"type": "Numeric",     "count": len(numeric_cols)},
            {"type": "Categorical", "count": len(categorical_cols)},
            {"type": "Datetime",    "count": len(datetime_cols)},
            {"type": "Boolean",     "count": len(bool_cols)},
            {"type": "Other",       "count": len(other_cols)},
        ]
    }


# ─────────────────────────────────────────────────────────────────────────────
# 8. SKEWNESS ANALYSIS
# ─────────────────────────────────────────────────────────────────────────────

def compute_skewness_analysis(df: pd.DataFrame) -> list:
    results = []
    numeric_df = df.select_dtypes(include=[np.number])
    for col in numeric_df.columns:
        s = numeric_df[col].dropna()
        if len(s) < 4:
            continue
        try:
            skew = s.skew()
            kurt = s.kurtosis()
            if math.isnan(skew):
                continue
            severity = "high" if abs(skew) > 2 else "medium" if abs(skew) > 1 else "low"
            direction = "right" if skew > 0.5 else "left" if skew < -0.5 else "symmetric"
            results.append({
                "column": col,
                "skewness": safe_float(skew),
                "kurtosis": safe_float(kurt),
                "severity": severity,
                "direction": direction,
                "interpretation": (
                    f"Strongly right-skewed — a long tail of high values may distort model training."
                    if skew > 2 else
                    f"Strongly left-skewed — a cluster of high values with a low-value tail."
                    if skew < -2 else
                    f"Moderately skewed ({direction}). Consider log/sqrt transform."
                    if abs(skew) > 1 else
                    f"Approximately symmetric. Good distribution shape."
                ),
            })
        except Exception:
            pass
    return sorted(results, key=lambda x: abs(x["skewness"] or 0), reverse=True)


# ─────────────────────────────────────────────────────────────────────────────
# 9. DIAGNOSIS — plain-English report card
# ─────────────────────────────────────────────────────────────────────────────

def generate_diagnosis(quality, leakage, imbalance, noise, col_stats, skewness, dtype_breakdown, df) -> dict:
    findings = []
    recommendations = []
    grade_points = []

    # ── Missing values ──────────────────────────────────────────────────────
    mr = quality["missing_rate_pct"]
    if mr == 0:
        findings.append({"type": "good", "category": "Missing Values",
            "title": "No missing values",
            "body": "Your dataset is complete — every cell has a value. This is ideal and means no imputation strategy is needed."})
        grade_points.append(100)
    elif mr < 5:
        findings.append({"type": "warning", "category": "Missing Values",
            "title": f"{mr}% of cells are missing",
            "body": f"A small amount of missing data ({quality['missing_cells']} cells). You can safely drop rows or use simple mean/median imputation. This is unlikely to significantly affect model performance."})
        grade_points.append(75)
        recommendations.append("Use median/mode imputation or drop rows with missing values for low-cardinality columns.")
    elif mr < 20:
        findings.append({"type": "warning", "category": "Missing Values",
            "title": f"{mr}% of cells are missing — moderate concern",
            "body": f"{quality['missing_cells']} cells missing. Consider advanced imputation (KNN, MICE) or flag missing values as a separate feature. Dropping rows could cause significant data loss."})
        grade_points.append(50)
        recommendations.append("Use KNN or iterative imputation. Consider adding a binary 'was_missing' indicator column for affected features.")
    else:
        findings.append({"type": "bad", "category": "Missing Values",
            "title": f"{mr}% of cells are missing — severe",
            "body": f"{quality['missing_cells']} cells missing. This level of missingness can severely bias model training. Columns with >50% missing should likely be dropped entirely."})
        grade_points.append(20)
        recommendations.append("Drop columns with >50% missing. For the rest, use advanced imputation and consider a sensitivity analysis.")

    # ── Worst missing columns ───────────────────────────────────────────────
    bad_cols = [c for c in quality["missing_per_column"] if c["missing_pct"] > 30]
    if bad_cols:
        names = ", ".join(c["column"] for c in bad_cols[:5])
        findings.append({"type": "bad", "category": "Missing Values",
            "title": f"{len(bad_cols)} column(s) are >30% empty",
            "body": f"Columns: {names}. These columns have too much missing data to be reliably imputed. Dropping them is recommended unless domain knowledge suggests otherwise."})
        recommendations.append(f"Consider dropping: {names}")

    # ── Duplicates ──────────────────────────────────────────────────────────
    dr = quality["duplicate_rows"]
    if dr == 0:
        findings.append({"type": "good", "category": "Duplicates",
            "title": "No duplicate rows found",
            "body": "All rows are unique. There's no risk of the model memorising repeated examples or inflating evaluation metrics."})
        grade_points.append(100)
    elif quality["duplicate_rate_pct"] < 5:
        findings.append({"type": "warning", "category": "Duplicates",
            "title": f"{dr} duplicate rows ({quality['duplicate_rate_pct']}%)",
            "body": "A small number of duplicates. These should be removed before training to prevent data leakage between train/test splits and inflated accuracy metrics."})
        grade_points.append(70)
        recommendations.append("Run df.drop_duplicates() before splitting into train/test sets.")
    else:
        findings.append({"type": "bad", "category": "Duplicates",
            "title": f"{dr} duplicate rows ({quality['duplicate_rate_pct']}%) — concerning",
            "body": f"Over {quality['duplicate_rate_pct']}% of rows are exact duplicates. This can cause severe data leakage and make your model appear far more accurate than it really is."})
        grade_points.append(30)
        recommendations.append("Remove all duplicates immediately with df.drop_duplicates(). Investigate why duplicates exist in your data pipeline.")

    # ── Leakage ─────────────────────────────────────────────────────────────
    if leakage["risk_level"] == "high":
        names = ", ".join(f["feature"] for f in leakage["leaky_features"])
        findings.append({"type": "bad", "category": "Data Leakage",
            "title": f"{len(leakage['leaky_features'])} feature(s) may leak the target",
            "body": f"Features {names} have |correlation| ≥ 0.9 with your target. This means they likely contain future information or are derived from the target — your model will appear perfect but fail in production."})
        grade_points.append(10)
        recommendations.append(f"Investigate and likely remove: {names}. These may be target-derived features or post-event features.")
    elif leakage["risk_level"] == "low":
        findings.append({"type": "good", "category": "Data Leakage",
            "title": "No obvious leakage detected",
            "body": "No single feature has suspiciously high correlation with the target (≥0.9). Note that leakage can still exist in subtler forms — always validate with time-aware cross-validation."})
        grade_points.append(90)

    # ── Imbalance ───────────────────────────────────────────────────────────
    if imbalance["risk_level"] == "high":
        findings.append({"type": "bad", "category": "Class Imbalance",
            "title": f"Severe imbalance — minority class is {imbalance['minority_class_pct']}%",
            "body": f"The minority class makes up only {imbalance['minority_class_pct']}% of samples. A naive classifier predicting the majority class would be {imbalance['majority_class_pct']}% accurate. Use SMOTE, class weights, or stratified sampling."})
        grade_points.append(20)
        recommendations.append("Apply SMOTE oversampling or set class_weight='balanced' in your classifier. Use F1, AUC-ROC, or precision-recall curves — not accuracy.")
    elif imbalance["risk_level"] == "medium":
        findings.append({"type": "warning", "category": "Class Imbalance",
            "title": f"Moderate imbalance — minority class is {imbalance['minority_class_pct']}%",
            "body": f"The minority class is below 15%. Model accuracy can be misleading. Consider using stratified k-fold cross-validation and weighted metrics."})
        grade_points.append(55)
        recommendations.append("Use stratified train/test split. Evaluate with F1-score rather than raw accuracy.")
    elif imbalance["risk_level"] == "low":
        findings.append({"type": "good", "category": "Class Imbalance",
            "title": "Classes are well balanced",
            "body": f"The minority class represents {imbalance.get('minority_class_pct', '?')}% of data — well above the 15% warning threshold. Standard training procedures should work without special balancing techniques."})
        grade_points.append(95)
    elif imbalance["status"] == "skipped":
        findings.append({"type": "info", "category": "Class Imbalance",
            "title": "Imbalance check skipped",
            "body": imbalance.get("reason", "Target column could not be evaluated for class balance.")})

    # ── Noise / Outliers ────────────────────────────────────────────────────
    nop = noise["overall_outlier_pct"]
    if noise["risk_level"] == "high":
        findings.append({"type": "bad", "category": "Outliers",
            "title": f"{nop}% of numeric values are extreme outliers",
            "body": f"{noise['total_outliers']} values fall outside the IQR×1.5 fences. Outliers this prevalent distort mean-based models (linear regression, neural nets) and can cause poor generalisation."})
        grade_points.append(30)
        recommendations.append("Investigate outlier columns. Apply Winsorization, log-transform, or RobustScaler. Consider whether outliers are genuine or data errors.")
    elif noise["risk_level"] == "medium":
        findings.append({"type": "warning", "category": "Outliers",
            "title": f"{nop}% outlier rate — moderate noise",
            "body": f"{noise['total_outliers']} values flagged as extreme. Tree-based models are robust to these, but linear models will be affected. A manual review is recommended."})
        grade_points.append(65)
        recommendations.append("Use RobustScaler instead of StandardScaler for linear models. Review the top outlier columns manually.")
    else:
        findings.append({"type": "good", "category": "Outliers",
            "title": "Outlier rate is within acceptable range",
            "body": f"Only {nop}% of values are extreme by IQR method. This is a normal level of variation and unlikely to significantly impact model quality."})
        grade_points.append(90)

    # ── Skewness ────────────────────────────────────────────────────────────
    high_skew = [s for s in skewness if s["severity"] == "high"]
    med_skew  = [s for s in skewness if s["severity"] == "medium"]
    if high_skew:
        names = ", ".join(s["column"] for s in high_skew[:4])
        findings.append({"type": "warning", "category": "Distribution Shape",
            "title": f"{len(high_skew)} column(s) are strongly skewed",
            "body": f"Columns {names} have |skewness| > 2. Linear models and distance-based algorithms (KNN, SVM) are sensitive to non-normal distributions and may underperform."})
        recommendations.append(f"Apply log1p or Box-Cox transform to skewed columns: {names}")
    elif med_skew:
        findings.append({"type": "info", "category": "Distribution Shape",
            "title": f"{len(med_skew)} column(s) have moderate skew",
            "body": "Some columns show moderate skewness. Tree-based models (XGBoost, Random Forest) are unaffected. For linear models, consider a square-root or log transform."})
    else:
        findings.append({"type": "good", "category": "Distribution Shape",
            "title": "Distributions are well-shaped",
            "body": "Numeric columns show low skewness. This is beneficial for linear models, logistic regression, and distance-based algorithms."})

    # ── Cardinality ─────────────────────────────────────────────────────────
    cat_stats = [c for c in col_stats if not c["is_numeric"]]
    high_card = [c for c in cat_stats if c["cardinality_pct"] > 50 and c["n_unique"] > 10]
    single_val = [c for c in col_stats if c["n_unique"] == 1]

    if single_val:
        names = ", ".join(c["column"] for c in single_val)
        findings.append({"type": "bad", "category": "Cardinality",
            "title": f"{len(single_val)} zero-variance column(s) detected",
            "body": f"Columns {names} have only one unique value. These are completely uninformative and must be dropped — they carry no predictive signal."})
        recommendations.append(f"Drop zero-variance columns: {names}")

    if high_card:
        names = ", ".join(c["column"] for c in high_card[:4])
        findings.append({"type": "warning", "category": "Cardinality",
            "title": f"{len(high_card)} high-cardinality categorical column(s)",
            "body": f"Columns {names} have very many unique values (>50% cardinality). One-hot encoding will explode dimensionality. Use target encoding, hashing, or embeddings instead."})
        recommendations.append(f"Use target encoding or feature hashing for high-cardinality columns: {names}")

    # ── Overall grade ───────────────────────────────────────────────────────
    avg = sum(grade_points) / len(grade_points) if grade_points else 50
    if avg >= 80:
        verdict = "This dataset is in good shape. With minor preprocessing it should be ready for modelling."
        verdict_type = "good"
    elif avg >= 55:
        verdict = "This dataset has notable issues that need addressing before modelling. Follow the recommendations."
        verdict_type = "warning"
    else:
        verdict = "This dataset has serious quality problems. Modelling on it as-is will likely produce unreliable results."
        verdict_type = "bad"

    n_good    = sum(1 for f in findings if f["type"] == "good")
    n_warning = sum(1 for f in findings if f["type"] == "warning")
    n_bad     = sum(1 for f in findings if f["type"] == "bad")

    return {
        "verdict": verdict,
        "verdict_type": verdict_type,
        "n_good": n_good,
        "n_warning": n_warning,
        "n_bad": n_bad,
        "findings": findings,
        "recommendations": recommendations,
    }


# ─────────────────────────────────────────────────────────────────────────────
# 10. MEMORY USAGE
# ─────────────────────────────────────────────────────────────────────────────

def compute_memory_info(df: pd.DataFrame) -> dict:
    mem_bytes = df.memory_usage(deep=True).sum()
    return {
        "total_bytes": int(mem_bytes),
        "total_kb": round(mem_bytes / 1024, 2),
        "total_mb": round(mem_bytes / (1024 * 1024), 4),
        "per_column": [
            {"column": col, "bytes": int(df[col].memory_usage(deep=True))}
            for col in df.columns
        ]
    }


# ─────────────────────────────────────────────────────────────────────────────
# MAIN ENDPOINT
# ─────────────────────────────────────────────────────────────────────────────

@app.post("/upload")
async def upload_csv(file: UploadFile = File(...), target_col: Optional[str] = None):
    if not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported.")
    try:
        contents = await file.read()
        df = pd.read_csv(StringIO(contents.decode("utf-8")))
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"Failed to parse CSV: {str(e)}")

    if df.empty:
        raise HTTPException(status_code=422, detail="CSV file is empty.")

    resolved_target = target_col or infer_target(df)

    quality     = compute_quality_score(df)
    col_stats   = compute_column_stats(df)
    corr_matrix = compute_correlation_matrix(df)
    leakage     = detect_leakage(df, resolved_target)
    imbalance   = detect_imbalance(df, resolved_target)
    noise       = detect_noise(df)
    skewness    = compute_skewness_analysis(df)
    dtype_info  = compute_dtype_breakdown(df)
    memory_info = compute_memory_info(df)
    diagnosis   = generate_diagnosis(quality, leakage, imbalance, noise, col_stats, skewness, dtype_info, df)

    def sanitize_val(v):
        if v is None:
            return None
        if isinstance(v, float) and (math.isnan(v) or math.isinf(v)):
            return None
        if isinstance(v, np.floating):
            f = float(v)
            return None if (math.isnan(f) or math.isinf(f)) else f
        if isinstance(v, np.bool_):
            return bool(v)
        if isinstance(v, np.integer):
            return int(v)
        return v

    raw_preview = df.head(5).to_dict(orient="records")
    preview = [{k: sanitize_val(v) for k, v in row.items()} for row in raw_preview]


    return numpy_safe_response({
        "filename": file.filename,
        "rows": len(df),
        "columns": len(df.columns),
        "column_names": list(df.columns),
        "target_column": resolved_target,
        "quality": quality,
        "column_stats": col_stats,
        "correlation": corr_matrix,
        "leakage": leakage,
        "imbalance": imbalance,
        "noise": noise,
        "skewness": skewness,
        "dtype_breakdown": dtype_info,
        "memory_info": memory_info,
        "diagnosis": diagnosis,
        "preview": preview,
    })


@app.get("/health")
def health():
    return {"status": "ok", "service": "DataLens API", "version": "2.0.0"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "backend.main:app",
        host="0.0.0.0",
        port=8000,
        log_level="info",
    )
