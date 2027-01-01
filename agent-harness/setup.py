"""Install the Yue Launcher agent harness (cli-anything-yue-launcher)."""

from pathlib import Path

from setuptools import find_namespace_packages, setup

ROOT = Path(__file__).parent
PACKAGE = ROOT / "cli_anything" / "yuelauncher"


def read_readme() -> str:
    candidate = PACKAGE / "README.md"
    return candidate.read_text(encoding="utf-8") if candidate.exists() else ""


setup(
    name="cli-anything-yue-launcher",
    version="1.0.0",
    description="Agent-native CLI for Yue Launcher (WinShortcutLauncher) configs",
    long_description=read_readme(),
    long_description_content_type="text/markdown",
    packages=find_namespace_packages(include=["cli_anything", "cli_anything.*"]),
    package_data={"cli_anything.yuelauncher": ["README.md", "skills/*.md"]},
    include_package_data=True,
    python_requires=">=3.10",
    install_requires=["click>=8.0"],
    entry_points={
        "console_scripts": [
            "cli-anything-yue-launcher=cli_anything.yuelauncher.yuelauncher_cli:main",
        ]
    },
    zip_safe=False,
)
