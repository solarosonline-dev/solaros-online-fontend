# Backend change: `Quote.solution_options`

Apply in `../solaros-online-backend`. The frontend already sends and reads `solution_options`.

## 1. `app/models/quote.py` — after `components_pricing_enabled`
```python
    # Alternative system designs offered side by side (on-grid, hybrid, DG backup,
    # zero export...). List of SolutionOption dicts, each priced as a lump sum.
    solution_options: Mapped[list | None] = mapped_column(JSONB)
```

## 2. `app/schemas/quote.py`
Add above `ComponentRow`:
```python
SolutionType = Literal["ONGRID", "OFFGRID", "HYBRID", "ONGRID_DG", "OFFGRID_DG", "ZERO_EXPORT"]


class SolutionOption(BaseModel):
    option_id: str
    type: SolutionType
    name: str
    lump_sum_price: float
    recommended: bool = False
    description: str | None = None
    notes: str | None = None
    solar_kw: float | None = None
    grid_kw: float | None = None
    dg_kw: float | None = None
    load_kw: float | None = None
    battery_kwh: float | None = None
    highlights: list[str] = []

    _validate_price = field_validator("lump_sum_price")(classmethod(_validate_non_negative))
    _validate_solar = field_validator("solar_kw")(classmethod(_validate_non_negative))
    _validate_grid = field_validator("grid_kw")(classmethod(_validate_non_negative))
    _validate_dg = field_validator("dg_kw")(classmethod(_validate_non_negative))
    _validate_load = field_validator("load_kw")(classmethod(_validate_non_negative))
    _validate_battery = field_validator("battery_kwh")(classmethod(_validate_non_negative))
```
Add `solution_options: list[SolutionOption] | None = None` after `components_pricing_enabled` in the create model, the update model and `QuoteResponse`.

## 3. `app/api/v1/endpoints/leads.py`
- `to_quote_response`: add `solution_options=quote.solution_options,`
- `create_quote` `Quote(...)`: add
  `solution_options=[o.model_dump() for o in data.solution_options] if data.solution_options is not None else None,`
- `update_quote`, next to the `data.components` block:
```python
    if data.solution_options is not None:
        quote.solution_options = [o.model_dump() for o in data.solution_options]
```
(Assigning `[]` is how the admin clears all options, so keep the `is not None` check.)

## 4. Migration `alembic/versions/e5f6a7b8c9d0_add_solution_options_to_quotes.py`
Current head is `b8d4f0a2c6e1`.
```python
revision = 'e5f6a7b8c9d0'
down_revision = 'b8d4f0a2c6e1'

def upgrade():
    op.add_column('quotes', sa.Column('solution_options', postgresql.JSONB(astext_type=sa.Text()), nullable=True))

def downgrade():
    op.drop_column('quotes', 'solution_options')
```
Then `alembic upgrade head`. The public quote endpoint reuses `QuoteResponse`, so the share page gets the field with no further change.
