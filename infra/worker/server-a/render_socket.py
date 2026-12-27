"""서버 A와 C의 사설 주소로 서버 A에 설치할 systemd 소켓을 만든다."""

import argparse
from ipaddress import IPv4Address, IPv4Network
from pathlib import Path
from string import Template

PRIVATE_NETWORKS = tuple(map(IPv4Network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))


def private_ipv4(value: str) -> IPv4Address:
    address = IPv4Address(value)
    if not any(address in network for network in PRIVATE_NETWORKS):
        raise argparse.ArgumentTypeError("VPC의 사설 IPv4 주소만 사용할 수 있습니다.")
    return address


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--backend", required=True, type=private_ipv4, help="서버 A의 사설 IPv4")
    parser.add_argument("--worker", required=True, type=private_ipv4, help="서버 C의 사설 IPv4")
    args = parser.parse_args()
    if args.backend == args.worker:
        parser.error("서버 A와 C의 주소가 같습니다.")
    source = Path(__file__).with_name("pingpong-worker-api.socket.in")
    print(Template(source.read_text()).substitute(vars(args)), end="")
