"""Writes docs/schema.sql (PostgreSQL DDL) from the SQLAlchemy models."""
from pathlib import Path

from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateIndex, CreateTable

from app import models  # noqa: F401
from app.database import Base

out = ["-- Generated from app/models.py (PostgreSQL). Tables are also auto-created on API startup.\n"]
for t in Base.metadata.sorted_tables:
    out.append(str(CreateTable(t).compile(dialect=postgresql.dialect())).strip() + ";\n")
    for ix in t.indexes:
        out.append(str(CreateIndex(ix).compile(dialect=postgresql.dialect())).strip() + ";\n")
Path(__file__).resolve().parents[2].joinpath("docs/schema.sql").write_text("\n".join(out))
print("schema written")
