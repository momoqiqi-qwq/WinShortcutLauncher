"""cli_anything.yuelauncher — agent harness for Yue Launcher.

The launcher's whole state is one JSON document (see core/project.py); this
package reads and writes it, and launches targets through the real Windows
shell instead of pretending to.
"""

__version__ = "1.0.0"
