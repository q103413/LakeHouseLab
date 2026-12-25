"""Run with spark-submit, using preconfigured paimon and iceberg catalogs."""
import argparse
import json
import time
import uuid
from pathlib import Path


def measure(spark, fmt, run_id, batch_size, batches):
    table = f"{fmt}.default.lake_lab_{run_id}"
    suffix = " USING iceberg" if fmt == "iceberg" else ""
    spark.sql(f"CREATE TABLE {table} (id BIGINT, amount BIGINT){suffix}")
    results = []
    for i in range(batches):
        n = (i + 1) * batch_size
        start = time.perf_counter()
        spark.sql(f"INSERT INTO {table} SELECT id, id % 997 FROM range({n-batch_size}, {n})")
        mark = time.perf_counter()
        count, total = spark.sql(f"SELECT count(*), sum(amount) FROM {table}").first()
        end = time.perf_counter()
        cycles, extra = divmod(n, 997)
        expected = cycles * 997 * 996 // 2 + extra * (extra - 1) // 2
        if count != n or total != expected:
            raise ValueError(f"{table} batch {i+1} failed count/sum validation")
        results.append(dict(rows=count, total=total, write_ms=round((mark-start)*1000, 2),
                            read_ms=round((end-mark)*1000, 2)))
    return dict(table=table, results=results)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--batch-size", type=int, default=100000)
    parser.add_argument("--batches", type=int, default=5)
    parser.add_argument("--first", choices=["iceberg", "paimon"], default="paimon")
    parser.add_argument("--output", default="comparison.json")
    args = parser.parse_args()
    if not 1 <= args.batches <= 100 or not 1 <= args.batch_size <= 10**8:
        parser.error("batches 1..100, batch-size 1..100000000")
    from pyspark.sql import SparkSession
    spark = SparkSession.builder.appName("LakeHouseLab").getOrCreate()
    try:
        run_id = uuid.uuid4().hex[:12]
        report = {"spark": spark.version, "run": run_id}
        for fmt in [args.first, "iceberg" if args.first == "paimon" else "paimon"]:
            if not spark.conf.get("spark.sql.catalog." + fmt, ""):
                raise RuntimeError("Missing catalog " + fmt)
            report[fmt] = measure(spark, fmt, run_id, args.batch_size, args.batches)
        Path(args.output).write_text(json.dumps(report, indent=2), encoding="utf8")
    finally:
        spark.stop()


if __name__ == "__main__":
    main()
