#!/usr/bin/env python3
import asyncio
import aiohttp
import time
from typing import List, Dict, Any

# Target URL
URL = "https://1lnhp4z4gg.execute-api.us-east-1.amazonaws.com/prod"

async def fetch(session: aiohttp.ClientSession, url: str, request_id: int) -> Dict[str, Any]:
    """Make a single HTTP GET request and return the result"""
    try:
        start_time = time.time()
        async with session.get(url) as response:
            data = await response.text()
            elapsed = time.time() - start_time
            return {
                "request_id": request_id,
                "status": response.status,
                "elapsed_time": elapsed,
                "data_length": len(data),
                "success": True
            }
    except Exception as e:
        return {
            "request_id": request_id,
            "success": False,
            "error": str(e)
        }

async def make_concurrent_requests(num_requests: int = 10) -> List[Dict[str, Any]]:
    """Make multiple concurrent HTTP GET requests"""
    async with aiohttp.ClientSession() as session:
        tasks = [fetch(session, URL, i) for i in range(num_requests)]
        return await asyncio.gather(*tasks)

async def main():
    """Main function to execute concurrent requests and display results"""
    print(f"Making 10 concurrent GET requests to {URL}")

    start_time = time.time()
    results = await make_concurrent_requests()
    total_time = time.time() - start_time

    # Print results
    print(f"\nCompleted 10 requests in {total_time:.4f} seconds")
    print("\nResults:")

    success_count = sum(1 for r in results if r["success"])
    print(f"Successful requests: {success_count}/10")

    for result in results:
        if result["success"]:
            print(f"Request {result['request_id']}: Status {result['status']}, "
                  f"Time: {result['elapsed_time']:.4f}s, Size: {result['data_length']} bytes")
        else:
            print(f"Request {result['request_id']}: Failed - {result['error']}")

if __name__ == "__main__":
    # Run the async main function
    asyncio.run(main())