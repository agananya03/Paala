"""Paala frost model: canopy temperature, frost probability, risk level and irrigation advice.

Entry point: paala_model.run.run(ingest, field). (Not re-exported here: a function named `run`
would shadow the `paala_model.run` module.)
"""
from .config import DEFAULT, Params

__all__ = ["DEFAULT", "Params"]
